import { ForbiddenException, Injectable, UnprocessableEntityException } from '@nestjs/common'

import { CashSessionsService } from '../cash-sessions/cash-sessions.service.js'
import type { Sessao } from '../common/auth/sessao.js'
import { violouUnicidade } from '../common/database/erros-do-banco.js'
import { erroNoCampo } from '../common/errors/filtro-de-erros.js'
import { hashDaRequisicao } from '../common/idempotencia/chave-de-idempotencia.js'
import type { Produto } from '../products/products.repository.js'
import { ProductsService } from '../products/products.service.js'
import { StockService } from '../stock/stock.service.js'
import {
  aplicarPagamentos,
  calcularDesconto,
  descontoAcimaDoLimite,
  subtotalDoItem,
} from './calculo-da-venda.js'
import { type Desconto, MAXIMO, type Pagamento, type RegistrarVendaDto } from './dto/venda.dto.js'
import { SalesRepository, type Venda } from './sales.repository.js'

export interface ResultadoDaVenda {
  venda: Venda
  repetida: boolean
}

interface ItemPedido {
  productId: string
  quantity: number
}

function vendaJaRegistrada() {
  return new UnprocessableEntityException('Esta venda já foi registrada com outros dados')
}

@Injectable()
export class SalesService {
  constructor(
    private readonly vendas: SalesRepository,
    private readonly caixas: CashSessionsService,
    private readonly produtos: ProductsService,
    private readonly estoque: StockService,
  ) {}

  async registrar(
    sessao: Sessao,
    chave: string,
    dados: RegistrarVendaDto,
  ): Promise<ResultadoDaVenda> {
    const storeId = sessao.storeId!
    // Minúsculas: o banco devolve o UUID assim, e as travas seguem a ordem do identificador
    const pedidos = dados.items.map(({ productId, quantity }) => ({
      productId: productId.toLowerCase(),
      quantity,
    }))
    const desconto = dados.discount && { type: dados.discount.type, value: dados.discount.value }
    const pagamentos = dados.payments.map(({ method, amount }) => ({ method, amount }))

    // Sempre nesta ordem, igual em toda venda, para duas vendas nunca esperarem uma pela outra:
    // caixa, produtos, saldos e, ao gravar, o contador da loja
    const caixaId = await this.caixas.travarAberto(sessao)
    const ids = [...new Set(pedidos.map(({ productId }) => productId))].sort()
    const produtos = await this.travarProdutos(storeId, ids)
    const custos = await this.estoque.travarSaldos(sessao, ids)

    // Depois das travas: a repetição simultânea já enxerga a venda que chegou antes (CA-14).
    // Antes das regras: ela responde como a original, mesmo com o caixa já fechado
    const hash = hashDaRequisicao({ storeId, items: pedidos, discount: desconto, pagamentos })
    const anterior = await this.vendas.buscarPorChave(chave)
    if (anterior) {
      if (anterior.hash !== hash) throw vendaJaRegistrada()
      return { venda: await this.vendas.buscar(anterior.id), repetida: true }
    }

    const regras = await this.vendas.regrasDaLoja(storeId)
    if (regras.exigeCaixa && !caixaId) {
      throw new UnprocessableEntityException('Abra o caixa antes de realizar uma venda')
    }

    const { itens, subtotal } = this.montarItens(pedidos, produtos, custos)
    const valorDoDesconto = this.conferirDesconto(sessao, subtotal, desconto, regras.descontoMaximo)
    const total = subtotal - valorDoDesconto
    const aplicados = this.conferirPagamentos(total, pagamentos)

    let id: string
    try {
      id = await this.vendas.registrar({
        tenantId: sessao.tenantId,
        storeId,
        userId: sessao.userId,
        cashSessionId: caixaId ?? null,
        subtotal,
        discount: valorDoDesconto,
        total,
        idempotencyKey: chave,
        requestHash: hash,
        itens,
        pagamentos: aplicados,
      })
    } catch (erro) {
      // A mesma chave, ao mesmo tempo, sem trava em comum: outros produtos, então outro corpo
      if (violouUnicidade(erro, 'sales_idempotency_key')) throw vendaJaRegistrada()
      throw erro
    }

    await this.estoque.baixarVenda(sessao, id, itens)
    const dinheiro = aplicados.find(({ method }) => method === 'cash')?.amount ?? 0
    if (caixaId && dinheiro > 0) {
      await this.caixas.registrarVenda(sessao, caixaId, id, dinheiro)
    }
    return { venda: await this.vendas.buscar(id), repetida: false }
  }

  private async travarProdutos(storeId: string, ids: string[]) {
    const produtos = new Map<string, Produto>()
    for (const id of ids) {
      await this.produtos.travarUnidade(id, 'movimentar')
      // Lido depois da trava: preço, nome e situação não mudam mais até o fim da venda
      produtos.set(id, await this.produtos.buscar(storeId, id))
    }
    return produtos
  }

  private montarItens(
    pedidos: ItemPedido[],
    produtos: Map<string, Produto>,
    custos: Map<string, number>,
  ) {
    let soma = 0n
    const itens = pedidos.map(({ productId, quantity }) => {
      const produto = produtos.get(productId)!
      if (produto.status !== 'active') {
        throw new UnprocessableEntityException(`O produto ${produto.name} está inativo`)
      }
      if (produto.unit === 'un' && quantity % 1000 !== 0) {
        throw erroNoCampo(
          'items',
          'Informe uma quantidade inteira para produto vendido por unidade',
        )
      }
      const subtotal = subtotalDoItem(produto.salePrice, quantity)
      soma += subtotal
      return {
        productId,
        name: produto.name,
        sku: produto.sku,
        unit: produto.unit,
        quantity,
        unitPrice: produto.salePrice,
        unitCost: custos.get(productId)!,
        subtotal: Number(subtotal),
      }
    })
    if (soma > BigInt(MAXIMO)) {
      throw erroNoCampo('items', 'O total da venda passa do valor permitido')
    }
    return { itens, subtotal: Number(soma) }
  }

  private conferirDesconto(
    sessao: Sessao,
    subtotal: number,
    desconto: Desconto | undefined,
    limite: number,
  ) {
    const valor = calcularDesconto(subtotal, desconto)
    if (valor > subtotal || (desconto?.type === 'percent' && desconto.value > 100)) {
      throw erroNoCampo('discount', 'O desconto não pode passar do subtotal da venda')
    }
    // O administrador não tem limite (CA-19)
    if (sessao.papel === 'operator' && descontoAcimaDoLimite(subtotal, desconto, limite)) {
      throw new ForbiddenException(`Desconto acima do limite de ${limite}% para operadores`)
    }
    return valor
  }

  private conferirPagamentos(total: number, pagamentos: Pagamento[]) {
    const resultado = aplicarPagamentos(total, pagamentos)
    if (resultado.situacao === 'excede') {
      throw new UnprocessableEntityException(
        'Pagamentos em PIX ou cartão não podem passar do valor da venda',
      )
    }
    if (resultado.situacao === 'insuficiente') {
      throw new UnprocessableEntityException('O valor dos pagamentos não cobre o total da venda')
    }
    return resultado.pagamentos
  }
}
