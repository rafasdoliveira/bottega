import { Injectable } from '@nestjs/common'

import { Database } from '../common/database/database.js'
import {
  formatarDinheiro,
  formatarQuantidade,
  type Unidade,
} from '../common/formatacao/formatacao.js'
import { custoMedioEmCentavos } from './custo-medio.js'

export type TipoDeMovimentacao = 'entry' | 'adjustment' | 'sale'

interface LinhaDaMovimentacao {
  id: string
  product_id: string
  unit: Unidade
  type: TipoDeMovimentacao
  quantity: string
  total_cost: string | null
  stock_before: string
  stock_after: string
  average_cost_after: string
  reason: string | null
  user_id: string
  user_name: string
  request_hash: string | null
  created_at: Date
}

export interface NovaMovimentacao {
  tenantId: string
  storeId: string
  productId: string
  userId: string
  type: TipoDeMovimentacao
  quantity: number
  totalCost: number | null
  stockBefore: number
  stockAfter: number
  averageCostAfter: number
  reason: string | null
  /** Na baixa da venda, a chave e o hash ficam na própria venda (ADR-010). */
  idempotencyKey: string | null
  requestHash: string | null
  saleId: string | null
}

export type Movimentacao = ReturnType<typeof paraResposta>

// O pg devolve bigint como texto; os valores cabem no number (limite nos DTOs, ADR-009)
function paraResposta(linha: LinhaDaMovimentacao) {
  const quantity = Number(linha.quantity)
  const totalCost = linha.total_cost === null ? null : Number(linha.total_cost)
  const stockBefore = Number(linha.stock_before)
  const stockAfter = Number(linha.stock_after)
  const averageCost = Number(linha.average_cost_after)
  return {
    id: linha.id,
    productId: linha.product_id,
    type: linha.type,
    quantity,
    quantityFormatted: formatarQuantidade(quantity, linha.unit),
    totalCost,
    totalCostFormatted: totalCost === null ? null : formatarDinheiro(totalCost),
    stockBefore,
    stockBeforeFormatted: formatarQuantidade(stockBefore, linha.unit),
    stockAfter,
    stockAfterFormatted: formatarQuantidade(stockAfter, linha.unit),
    averageCost,
    averageCostFormatted: formatarDinheiro(custoMedioEmCentavos(averageCost)),
    reason: linha.reason,
    user: { id: linha.user_id, name: linha.user_name },
    createdAt: linha.created_at,
  }
}

const CONSULTA = `
  SELECT m.id, m.product_id, p.unit, m.type, m.quantity, m.total_cost, m.stock_before,
    m.stock_after, m.average_cost_after, m.reason, m.user_id, u.name AS user_name,
    m.request_hash, m.created_at
  FROM stock_movements m
  JOIN products p ON p.id = m.product_id
  JOIN users u ON u.id = m.user_id`

@Injectable()
export class StockRepository {
  constructor(private readonly db: Database) {}

  /**
   * Trava o saldo do produto na loja até o fim da transação, criando a linha se faltar: duas
   * operações no mesmo produto e loja passam uma de cada vez (SPEC-003 CA-8).
   */
  async travarSaldo(tenantId: string, storeId: string, productId: string) {
    const client = this.db.transacao()
    await client.query(
      `INSERT INTO product_stocks (tenant_id, store_id, product_id) VALUES ($1, $2, $3)
       ON CONFLICT (store_id, product_id) DO NOTHING`,
      [tenantId, storeId, productId],
    )
    const { rows } = await client.query<{ current_stock: string; average_cost: string }>(
      `SELECT current_stock, average_cost FROM product_stocks
       WHERE store_id = $1 AND product_id = $2 FOR UPDATE`,
      [storeId, productId],
    )
    return { saldo: Number(rows[0]!.current_stock), custoMedio: Number(rows[0]!.average_cost) }
  }

  async permiteEstoqueNegativo(storeId: string) {
    const { rows } = await this.db
      .transacao()
      .query<{ allow_negative_stock: boolean }>(
        'SELECT allow_negative_stock FROM store_settings WHERE store_id = $1',
        [storeId],
      )
    return rows[0]?.allow_negative_stock ?? false
  }

  async buscarPorChave(chave: string) {
    const { rows } = await this.db
      .transacao()
      .query<LinhaDaMovimentacao>(`${CONSULTA} WHERE m.idempotency_key = $1`, [chave])
    const linha = rows[0]
    return linha && { hash: linha.request_hash, movimentacao: paraResposta(linha) }
  }

  async registrar(nova: NovaMovimentacao) {
    const client = this.db.transacao()
    await client.query(
      `UPDATE product_stocks SET current_stock = $3, average_cost = $4
       WHERE store_id = $1 AND product_id = $2`,
      [nova.storeId, nova.productId, nova.stockAfter, nova.averageCostAfter],
    )
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO stock_movements (tenant_id, store_id, product_id, user_id, type, quantity,
         total_cost, stock_before, stock_after, average_cost_after, reason, idempotency_key,
         request_hash, sale_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING id`,
      [
        nova.tenantId,
        nova.storeId,
        nova.productId,
        nova.userId,
        nova.type,
        nova.quantity,
        nova.totalCost,
        nova.stockBefore,
        nova.stockAfter,
        nova.averageCostAfter,
        nova.reason,
        nova.idempotencyKey,
        nova.requestHash,
        nova.saleId,
      ],
    )
    return rows[0]!.id
  }

  async buscar(id: string) {
    const { rows } = await this.db
      .transacao()
      .query<LinhaDaMovimentacao>(`${CONSULTA} WHERE m.id = $1`, [id])
    return paraResposta(rows[0]!)
  }

  async listar(storeId: string, productId: string) {
    const { rows } = await this.db.transacao().query<LinhaDaMovimentacao>(
      `${CONSULTA} WHERE m.store_id = $1 AND m.product_id = $2
       ORDER BY m.created_at DESC, m.id`,
      [storeId, productId],
    )
    return rows.map(paraResposta)
  }
}
