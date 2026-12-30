import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common'
import { isUUID } from 'class-validator'

import { CategoriesService } from '../categories/categories.service.js'
import type { Sessao } from '../common/auth/sessao.js'
import { violouChaveEstrangeira, violouUnicidade } from '../common/database/erros-do-banco.js'
import { erroNoCampo } from '../common/errors/filtro-de-erros.js'
import type { Unidade } from '../common/formatacao/formatacao.js'
import type { AlterarProdutoDto, CriarProdutoDto, FiltroDeProdutosDto } from './dto/produto.dto.js'
import { type DadosDoProduto, ProductsRepository } from './products.repository.js'

const MENSAGEM_NAO_ENCONTRADO = 'Produto não encontrado'

function textoOuNulo(valor: string | null | undefined) {
  return valor?.trim() || null
}

/** Traduz a violação dos índices únicos de products nas mensagens da SPEC-002 (CA-2 e CA-3). */
function conflitoDeCadastro(erro: unknown) {
  if (violouUnicidade(erro, 'products_sku_key'))
    return new ConflictException('Já existe um produto com este SKU')
  if (violouUnicidade(erro, 'products_barcode_key'))
    return new ConflictException('Código de barras já cadastrado')
  return erro
}

// Quantidades em milésimos da unidade; produto por unidade só aceita unidades inteiras (ADR-009)
function conferirEstoqueMinimo(minimo: number | undefined, unidade: Unidade) {
  if (minimo !== undefined && unidade === 'un' && minimo % 1000 !== 0) {
    throw erroNoCampo('minStock', 'Informe uma quantidade inteira para produto vendido por unidade')
  }
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly produtos: ProductsRepository,
    private readonly categorias: CategoriesService,
  ) {}

  listar(storeId: string, filtro: FiltroDeProdutosDto) {
    return this.produtos.listar(storeId, { ...filtro, search: filtro.search?.trim() })
  }

  async buscar(storeId: string, id: string) {
    const produto = isUUID(id) ? await this.produtos.buscar(storeId, id) : undefined
    if (!produto) throw new NotFoundException(MENSAGEM_NAO_ENCONTRADO)
    return produto
  }

  async criar(sessao: Sessao, storeId: string, dados: CriarProdutoDto) {
    await this.conferirCategoria(dados.categoryId)
    conferirEstoqueMinimo(dados.minStock, dados.unit)

    const produto: DadosDoProduto = {
      name: dados.name.trim(),
      sku: textoOuNulo(dados.sku) ?? (await this.gerarSku(sessao.tenantId)),
      barcode: textoOuNulo(dados.barcode),
      unit: dados.unit,
      salePrice: dados.salePrice,
      categoryId: dados.categoryId ?? null,
      status: 'active',
    }
    let id: string
    try {
      id = await this.produtos.criar(sessao.tenantId, produto)
    } catch (erro) {
      throw conflitoDeCadastro(erro)
    }
    if (dados.minStock !== undefined) {
      await this.produtos.definirEstoqueMinimo(sessao.tenantId, storeId, id, dados.minStock)
    }
    return this.buscar(storeId, id)
  }

  async alterar(sessao: Sessao, storeId: string, id: string, dados: AlterarProdutoDto) {
    await this.buscar(storeId, id)
    if (dados.categoryId) await this.conferirCategoria(dados.categoryId)
    const unidadeAtual = await this.travarUnidade(id, 'alterar')
    const unidade = dados.unit ?? unidadeAtual
    conferirEstoqueMinimo(dados.minStock, unidade)
    if (dados.minStock !== undefined) {
      await this.produtos.definirEstoqueMinimo(sessao.tenantId, storeId, id, dados.minStock)
    }
    // Depois de gravar o mínimo: a mesma edição pode corrigir o da loja selecionada
    if (unidade === 'un' && unidadeAtual !== 'un') await this.conferirQuantidadesInteiras(id)

    try {
      await this.produtos.alterar(id, {
        name: dados.name?.trim(),
        sku: dados.sku?.trim(),
        barcode: dados.barcode === undefined ? undefined : textoOuNulo(dados.barcode),
        unit: dados.unit,
        salePrice: dados.salePrice,
        categoryId: dados.categoryId,
        status: dados.status,
      })
    } catch (erro) {
      throw conflitoDeCadastro(erro)
    }
    return this.buscar(storeId, id)
  }

  /** Unidade do produto, que não muda até o fim da transação de quem chamou. */
  async travarUnidade(id: string, para: 'alterar' | 'movimentar') {
    const unidade = await this.produtos.travarUnidade(id, para)
    if (!unidade) throw new NotFoundException(MENSAGEM_NAO_ENCONTRADO)
    return unidade
  }

  async excluir(id: string) {
    let excluido: boolean
    try {
      excluido = isUUID(id) && (await this.produtos.excluir(id))
    } catch (erro) {
      // O livro de movimentações é imutável (SPEC-003): o produto com histórico só é inativado
      // Todo produto vendido tem os dois vínculos, e o banco acusa qualquer um deles primeiro
      if (
        violouChaveEstrangeira(erro, 'stock_movements_product_fkey') ||
        violouChaveEstrangeira(erro, 'sale_items_product_fkey')
      ) {
        throw new UnprocessableEntityException(
          'Produto com movimentações de estoque não pode ser excluído; inative-o',
        )
      }
      throw erro
    }
    if (!excluido) throw new NotFoundException(MENSAGEM_NAO_ENCONTRADO)
  }

  private async conferirQuantidadesInteiras(id: string) {
    if (await this.produtos.temQuantidadeFracionada(id)) {
      throw new UnprocessableEntityException(
        'A unidade não pode mudar para un: há loja com saldo ou estoque mínimo fracionado deste produto',
      )
    }
  }

  private async conferirCategoria(categoryId: string | null | undefined) {
    if (!categoryId) return
    if (!(await this.categorias.buscar(categoryId))) {
      throw erroNoCampo('categoryId', 'Escolha uma categoria válida')
    }
  }

  /** P00001, P00002...; pula o código que alguém já digitou à mão (SPEC-002 CA-11). */
  private async gerarSku(tenantId: string) {
    for (;;) {
      const numero = await this.produtos.proximoNumeroDeSku(tenantId)
      const sku = `P${String(numero).padStart(5, '0')}`
      if (!(await this.produtos.skuEmUso(sku))) return sku
    }
  }
}
