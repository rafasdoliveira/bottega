import { Injectable } from '@nestjs/common'

import { Database } from '../common/database/database.js'
import {
  formatarDinheiro,
  formatarQuantidade,
  type Unidade,
} from '../common/formatacao/formatacao.js'
import type { StatusDoProduto } from './dto/produto.dto.js'

interface LinhaDoProduto {
  id: string
  name: string
  sku: string
  barcode: string | null
  unit: Unidade
  sale_price: string
  status: StatusDoProduto
  category_id: string | null
  category_name: string | null
  current_stock: string
  min_stock: string
}

export type Produto = ReturnType<typeof paraResposta>

export interface DadosDoProduto {
  name: string
  sku: string
  barcode: string | null
  unit: Unidade
  salePrice: number
  categoryId: string | null
  status: StatusDoProduto
}

export interface Filtro {
  search?: string
  status?: StatusDoProduto
  categoryId?: string
}

// O pg devolve bigint como texto; os valores cabem no number (limite nos DTOs, ADR-009)
function paraResposta(linha: LinhaDoProduto) {
  const salePrice = Number(linha.sale_price)
  const currentStock = Number(linha.current_stock)
  const minStock = Number(linha.min_stock)
  return {
    id: linha.id,
    name: linha.name,
    sku: linha.sku,
    barcode: linha.barcode,
    unit: linha.unit,
    salePrice,
    salePriceFormatted: formatarDinheiro(salePrice),
    status: linha.status,
    category: linha.category_id ? { id: linha.category_id, name: linha.category_name! } : null,
    currentStock,
    quantityFormatted: formatarQuantidade(currentStock, linha.unit),
    minStock,
    minStockFormatted: formatarQuantidade(minStock, linha.unit),
  }
}

// Saldo e mínimo só da loja selecionada; produto sem linha em product_stocks tem saldo zero
const CONSULTA = `
  SELECT p.id, p.name, p.sku, p.barcode, p.unit, p.sale_price, p.status,
    c.id AS category_id, c.name AS category_name,
    coalesce(ps.current_stock, 0) AS current_stock,
    coalesce(ps.min_stock, 0) AS min_stock
  FROM products p
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN product_stocks ps ON ps.product_id = p.id AND ps.store_id = $1`

const COLUNAS: Record<keyof DadosDoProduto, string> = {
  name: 'name',
  sku: 'sku',
  barcode: 'barcode',
  unit: 'unit',
  salePrice: 'sale_price',
  categoryId: 'category_id',
  status: 'status',
}

@Injectable()
export class ProductsRepository {
  constructor(private readonly db: Database) {}

  async listar(storeId: string, filtro: Filtro) {
    const valores: unknown[] = [storeId]
    const condicoes: string[] = []
    if (filtro.search) {
      valores.push(filtro.search)
      const termo = `$${valores.length}`
      // strpos, e não LIKE: o termo é procurado como texto, sem % e _ virarem curingas.
      // unaccent antes do lower: com collation C, o lower não converte letras acentuadas
      condicoes.push(
        `(strpos(lower(unaccent(p.name)), lower(unaccent(${termo}))) > 0
          OR lower(p.sku) = lower(${termo}) OR p.barcode = ${termo})`,
      )
    }
    if (filtro.status) {
      valores.push(filtro.status)
      condicoes.push(`p.status = $${valores.length}`)
    }
    if (filtro.categoryId) {
      valores.push(filtro.categoryId)
      condicoes.push(`p.category_id = $${valores.length}`)
    }
    const onde = condicoes.length > 0 ? `WHERE ${condicoes.join(' AND ')}` : ''
    const { rows } = await this.db
      .transacao()
      .query<LinhaDoProduto>(`${CONSULTA} ${onde} ORDER BY lower(p.name), p.sku`, valores)
    return rows.map(paraResposta)
  }

  async buscar(storeId: string, id: string) {
    const { rows } = await this.db
      .transacao()
      .query<LinhaDoProduto>(`${CONSULTA} WHERE p.id = $2`, [storeId, id])
    return rows[0] && paraResposta(rows[0])
  }

  /** Próximo número da sequência de SKU do tenant; a linha fica travada até o fim da transação. */
  async proximoNumeroDeSku(tenantId: string) {
    const { rows } = await this.db.transacao().query<{ last_value: number }>(
      `INSERT INTO product_sku_sequences (tenant_id, last_value) VALUES ($1, 1)
       ON CONFLICT (tenant_id) DO UPDATE SET last_value = product_sku_sequences.last_value + 1
       RETURNING last_value`,
      [tenantId],
    )
    return rows[0]!.last_value
  }

  async skuEmUso(sku: string) {
    const { rowCount } = await this.db
      .transacao()
      .query('SELECT 1 FROM products WHERE lower(sku) = lower($1)', [sku])
    return (rowCount ?? 0) > 0
  }

  async criar(tenantId: string, dados: DadosDoProduto) {
    const { rows } = await this.db.transacao().query<{ id: string }>(
      `INSERT INTO products (tenant_id, name, sku, barcode, unit, sale_price, category_id, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [
        tenantId,
        dados.name,
        dados.sku,
        dados.barcode,
        dados.unit,
        dados.salePrice,
        dados.categoryId,
        dados.status,
      ],
    )
    return rows[0]!.id
  }

  async alterar(id: string, dados: Partial<DadosDoProduto>) {
    const campos = Object.entries(dados).filter(([, valor]) => valor !== undefined)
    if (campos.length === 0) return
    const atribuicoes = campos.map(
      ([campo], indice) => `${COLUNAS[campo as keyof DadosDoProduto]} = $${indice + 2}`,
    )
    await this.db
      .transacao()
      .query(`UPDATE products SET ${atribuicoes.join(', ')}, updated_at = now() WHERE id = $1`, [
        id,
        ...campos.map(([, valor]) => valor),
      ])
  }

  /**
   * Trava o cadastro até o fim da transação: a troca de unidade espera as movimentações em
   * andamento, e as novas esperam a troca. Entre si, as movimentações não se bloqueiam.
   */
  async travarUnidade(id: string, para: 'alterar' | 'movimentar') {
    const trava = para === 'alterar' ? 'FOR NO KEY UPDATE' : 'FOR SHARE'
    const { rows } = await this.db
      .transacao()
      .query<{ unit: Unidade }>(`SELECT unit FROM products WHERE id = $1 ${trava}`, [id])
    return rows[0]?.unit
  }

  /** Saldo ou estoque mínimo que não é múltiplo de uma unidade inteira, em qualquer loja. */
  async temQuantidadeFracionada(id: string) {
    const { rowCount } = await this.db.transacao().query(
      `SELECT 1 FROM product_stocks
       WHERE product_id = $1 AND (current_stock % 1000 <> 0 OR min_stock % 1000 <> 0)
       LIMIT 1`,
      [id],
    )
    return (rowCount ?? 0) > 0
  }

  async definirEstoqueMinimo(tenantId: string, storeId: string, productId: string, minimo: number) {
    await this.db.transacao().query(
      `INSERT INTO product_stocks (tenant_id, store_id, product_id, min_stock)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (store_id, product_id) DO UPDATE SET min_stock = excluded.min_stock`,
      [tenantId, storeId, productId, minimo],
    )
  }

  async excluir(id: string) {
    const { rowCount } = await this.db.transacao().query('DELETE FROM products WHERE id = $1', [id])
    return (rowCount ?? 0) > 0
  }
}
