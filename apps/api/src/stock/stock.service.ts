import { Injectable, UnprocessableEntityException } from '@nestjs/common'

import type { Sessao } from '../common/auth/sessao.js'
import { violouUnicidade } from '../common/database/erros-do-banco.js'
import { erroNoCampo } from '../common/errors/filtro-de-erros.js'
import {
  hashDaRequisicao,
  operacaoJaRegistrada,
} from '../common/idempotencia/chave-de-idempotencia.js'
import { ProductsService } from '../products/products.service.js'
import { custoMedioEmCentavos, novoCustoMedio } from './custo-medio.js'
import type { AjusteDeEstoqueDto, EntradaDeEstoqueDto } from './dto/movimentacao.dto.js'
import { type Movimentacao, StockRepository, type TipoDeMovimentacao } from './stock.repository.js'

export interface Resultado {
  movimentacao: Movimentacao
  repetida: boolean
}

interface Operacao {
  type: Exclude<TipoDeMovimentacao, 'sale'>
  productId: string
  quantity: number
  totalCost: number | null
  reason: string | null
}

interface ItemVendido {
  productId: string
  name: string
  quantity: number
}

@Injectable()
export class StockService {
  constructor(
    private readonly estoque: StockRepository,
    private readonly produtos: ProductsService,
  ) {}

  registrarEntrada(sessao: Sessao, chave: string, dados: EntradaDeEstoqueDto) {
    return this.registrar(sessao, chave, {
      type: 'entry',
      productId: dados.productId,
      quantity: dados.quantity,
      totalCost: dados.totalCost,
      reason: null,
    })
  }

  registrarAjuste(sessao: Sessao, chave: string, dados: AjusteDeEstoqueDto) {
    return this.registrar(sessao, chave, {
      type: 'adjustment',
      productId: dados.productId,
      quantity: dados.quantity,
      totalCost: null,
      reason: dados.reason.trim(),
    })
  }

  /**
   * Trava os saldos dos produtos até o fim da transação, na ordem recebida, e devolve o custo
   * médio de cada um em centavos, como a venda o copia (SPEC-004 CA-9).
   */
  async travarSaldos(sessao: Sessao, productIds: string[]) {
    const custos = new Map<string, number>()
    for (const id of productIds) {
      const { custoMedio } = await this.estoque.travarSaldo(sessao.tenantId, sessao.storeId!, id)
      custos.set(id, custoMedioEmCentavos(custoMedio))
    }
    return custos
  }

  /** Baixa dos itens de uma venda, com os saldos já travados por `travarSaldos`. */
  async baixarVenda(sessao: Sessao, saleId: string, itens: ItemVendido[]) {
    const storeId = sessao.storeId!
    const permiteNegativo = await this.estoque.permiteEstoqueNegativo(storeId)
    for (const item of itens) {
      // Relido a cada item: o mesmo produto pode aparecer em mais de uma linha da venda
      const { saldo, custoMedio } = await this.estoque.travarSaldo(
        sessao.tenantId,
        storeId,
        item.productId,
      )
      const saldoDepois = saldo - item.quantity
      if (saldoDepois < 0 && !permiteNegativo) {
        throw new UnprocessableEntityException(`Estoque insuficiente para ${item.name}`)
      }
      await this.estoque.registrar({
        tenantId: sessao.tenantId,
        storeId,
        productId: item.productId,
        userId: sessao.userId,
        type: 'sale',
        quantity: -item.quantity,
        totalCost: null,
        stockBefore: saldo,
        stockAfter: saldoDepois,
        averageCostAfter: custoMedio,
        reason: null,
        idempotencyKey: null,
        requestHash: null,
        saleId,
      })
    }
  }

  async listar(storeId: string, productId: string) {
    await this.produtos.buscar(storeId, productId)
    return this.estoque.listar(storeId, productId)
  }

  private async registrar(sessao: Sessao, chave: string, operacao: Operacao): Promise<Resultado> {
    const storeId = sessao.storeId!
    await this.produtos.buscar(storeId, operacao.productId)
    // Antes do saldo, na mesma ordem da troca de unidade, para as duas não se travarem
    const unidade = await this.produtos.travarUnidade(operacao.productId, 'movimentar')

    const { saldo, custoMedio } = await this.estoque.travarSaldo(
      sessao.tenantId,
      storeId,
      operacao.productId,
    )
    // Depois da trava: a repetição simultânea da mesma operação já enxerga a que chegou antes
    // A loja entra no hash: a mesma chave em outra loja é outra operação, e é recusada
    const hash = hashDaRequisicao({ ...operacao, storeId })
    const anterior = await this.estoque.buscarPorChave(chave)
    if (anterior) {
      if (anterior.hash !== hash) throw operacaoJaRegistrada()
      return { movimentacao: anterior.movimentacao, repetida: true }
    }
    // Depois da chave: a repetição responde como a original, mesmo que a unidade tenha mudado
    if (unidade === 'un' && operacao.quantity % 1000 !== 0) {
      throw erroNoCampo(
        'quantity',
        'Informe uma quantidade inteira para produto vendido por unidade',
      )
    }

    const saldoDepois = saldo + operacao.quantity
    if (saldoDepois < 0 && !(await this.estoque.permiteEstoqueNegativo(storeId))) {
      throw new UnprocessableEntityException('Estoque insuficiente')
    }
    // Ajuste não muda o custo médio; só a entrada pondera (SPEC-003)
    const custoDepois =
      operacao.type === 'entry'
        ? novoCustoMedio({
            saldo,
            custoMedio,
            quantidade: operacao.quantity,
            custoTotal: operacao.totalCost!,
          })
        : custoMedio

    let id: string
    try {
      id = await this.estoque.registrar({
        tenantId: sessao.tenantId,
        storeId,
        productId: operacao.productId,
        userId: sessao.userId,
        type: operacao.type,
        quantity: operacao.quantity,
        totalCost: operacao.totalCost,
        stockBefore: saldo,
        stockAfter: saldoDepois,
        averageCostAfter: custoDepois,
        reason: operacao.reason,
        idempotencyKey: chave,
        requestHash: hash,
        saleId: null,
      })
    } catch (erro) {
      // A mesma chave, ao mesmo tempo, em outro produto ou loja: o hash difere, então é recusa
      if (violouUnicidade(erro, 'stock_movements_idempotency_key')) throw operacaoJaRegistrada()
      throw erro
    }
    return { movimentacao: await this.estoque.buscar(id), repetida: false }
  }
}
