import { Injectable } from '@nestjs/common'

import { Database } from '../common/database/database.js'
import {
  formatarDinheiro,
  formatarQuantidade,
  type Unidade,
} from '../common/formatacao/formatacao.js'
import type { PagamentoAplicado } from './calculo-da-venda.js'
import type { FormaDePagamento } from './dto/venda.dto.js'

interface LinhaDaVenda {
  id: string
  store_id: string
  cash_session_id: string | null
  number: number
  subtotal: string
  discount: string
  total: string
  user_id: string
  user_name: string
  request_hash: string
  created_at: Date
}

interface LinhaDoItem {
  id: string
  product_id: string
  name: string
  sku: string
  unit: Unidade
  quantity: string
  unit_price: string
  subtotal: string
}

interface LinhaDoPagamento {
  id: string
  method: FormaDePagamento
  amount: string
  received_amount: string | null
  change_amount: string | null
}

export interface NovoItem {
  productId: string
  name: string
  sku: string
  unit: Unidade
  quantity: number
  unitPrice: number
  /** Custo médio vigente, já em centavos (CA-9). */
  unitCost: number
  subtotal: number
}

export interface NovaVenda {
  tenantId: string
  storeId: string
  userId: string
  cashSessionId: string | null
  subtotal: number
  discount: number
  total: number
  idempotencyKey: string
  requestHash: string
  itens: NovoItem[]
  pagamentos: PagamentoAplicado[]
}

export type Venda = Awaited<ReturnType<SalesRepository['buscar']>>

function dinheiroOuNulo(valor: string | null) {
  return valor === null ? null : Number(valor)
}

function textoOuNulo(centavos: number | null) {
  return centavos === null ? null : formatarDinheiro(centavos)
}

// Sem unit_cost: o operador registra vendas, mas não vê custos (SPEC-003, "Quem usa")
function itemParaResposta(linha: LinhaDoItem) {
  const quantity = Number(linha.quantity)
  const unitPrice = Number(linha.unit_price)
  const subtotal = Number(linha.subtotal)
  return {
    id: linha.id,
    productId: linha.product_id,
    name: linha.name,
    sku: linha.sku,
    unit: linha.unit,
    quantity,
    quantityFormatted: formatarQuantidade(quantity, linha.unit),
    unitPrice,
    unitPriceFormatted: formatarDinheiro(unitPrice),
    subtotal,
    subtotalFormatted: formatarDinheiro(subtotal),
  }
}

function pagamentoParaResposta(linha: LinhaDoPagamento) {
  const amount = Number(linha.amount)
  const receivedAmount = dinheiroOuNulo(linha.received_amount)
  const changeAmount = dinheiroOuNulo(linha.change_amount)
  return {
    id: linha.id,
    method: linha.method,
    amount,
    amountFormatted: formatarDinheiro(amount),
    receivedAmount,
    receivedAmountFormatted: textoOuNulo(receivedAmount),
    changeAmount,
    changeAmountFormatted: textoOuNulo(changeAmount),
  }
}

@Injectable()
export class SalesRepository {
  constructor(private readonly db: Database) {}

  async regrasDaLoja(storeId: string) {
    const { rows } = await this.db
      .transacao()
      .query<{ exigeCaixa: boolean; descontoMaximo: number }>(
        `SELECT require_open_cash_session AS "exigeCaixa",
         operator_max_discount_percent AS "descontoMaximo"
       FROM store_settings WHERE store_id = $1`,
        [storeId],
      )
    return rows[0]!
  }

  async buscarPorChave(chave: string) {
    const { rows } = await this.db
      .transacao()
      .query<{ id: string; request_hash: string }>(
        'SELECT id, request_hash FROM sales WHERE idempotency_key = $1',
        [chave],
      )
    return rows[0] && { id: rows[0].id, hash: rows[0].request_hash }
  }

  async registrar(nova: NovaVenda) {
    const client = this.db.transacao()
    // O contador fica travado até o fim da transação: números em sequência e sem buracos (CA-20)
    const { rows: contador } = await client.query<{ last_sale_number: number }>(
      `UPDATE stores SET last_sale_number = last_sale_number + 1 WHERE id = $1
       RETURNING last_sale_number`,
      [nova.storeId],
    )
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO sales (tenant_id, store_id, user_id, cash_session_id, number, subtotal,
         discount, total, idempotency_key, request_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [
        nova.tenantId,
        nova.storeId,
        nova.userId,
        nova.cashSessionId,
        contador[0]!.last_sale_number,
        nova.subtotal,
        nova.discount,
        nova.total,
        nova.idempotencyKey,
        nova.requestHash,
      ],
    )
    const id = rows[0]!.id
    for (const [indice, item] of nova.itens.entries()) {
      await client.query(
        `INSERT INTO sale_items (tenant_id, sale_id, product_id, position, name, sku, unit,
           quantity, unit_price, unit_cost, subtotal)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          nova.tenantId,
          id,
          item.productId,
          indice + 1,
          item.name,
          item.sku,
          item.unit,
          item.quantity,
          item.unitPrice,
          item.unitCost,
          item.subtotal,
        ],
      )
    }
    for (const [indice, pagamento] of nova.pagamentos.entries()) {
      await client.query(
        `INSERT INTO sale_payments (tenant_id, sale_id, position, method, amount,
           received_amount, change_amount)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          nova.tenantId,
          id,
          indice + 1,
          pagamento.method,
          pagamento.amount,
          pagamento.receivedAmount,
          pagamento.changeAmount,
        ],
      )
    }
    return id
  }

  async buscar(id: string) {
    const client = this.db.transacao()
    const { rows } = await client.query<LinhaDaVenda>(
      `SELECT s.*, u.name AS user_name FROM sales s JOIN users u ON u.id = s.user_id
       WHERE s.id = $1`,
      [id],
    )
    const { rows: itens } = await client.query<LinhaDoItem>(
      'SELECT * FROM sale_items WHERE sale_id = $1 ORDER BY position',
      [id],
    )
    const { rows: pagamentos } = await client.query<LinhaDoPagamento>(
      'SELECT * FROM sale_payments WHERE sale_id = $1 ORDER BY position',
      [id],
    )
    const linha = rows[0]!
    const subtotal = Number(linha.subtotal)
    const discount = Number(linha.discount)
    const total = Number(linha.total)
    return {
      id: linha.id,
      number: linha.number,
      storeId: linha.store_id,
      cashSessionId: linha.cash_session_id,
      user: { id: linha.user_id, name: linha.user_name },
      subtotal,
      subtotalFormatted: formatarDinheiro(subtotal),
      discount,
      discountFormatted: formatarDinheiro(discount),
      total,
      totalFormatted: formatarDinheiro(total),
      items: itens.map(itemParaResposta),
      payments: pagamentos.map(pagamentoParaResposta),
      createdAt: linha.created_at,
    }
  }
}
