import { Injectable } from '@nestjs/common'

import { Database } from '../common/database/database.js'
import { formatarDinheiro } from '../common/formatacao/formatacao.js'
import type { TipoManual } from './dto/caixa.dto.js'

interface LinhaDaSessao {
  id: string
  store_id: string
  user_id: string
  user_name: string
  status: 'open' | 'closed'
  opening_amount: string
  counted_amount: string | null
  expected_amount: string | null
  difference: string | null
  opened_at: Date
  opened_at_formatted: string
  opened_on_another_day: boolean
  closed_at: Date | null
  closed_at_formatted: string | null
  closed_by: string | null
  closed_by_name: string | null
}

interface LinhaDaMovimentacao {
  id: string
  cash_session_id: string
  type: TipoManual
  amount: string
  description: string
  user_id: string
  user_name: string
  request_hash: string | null
  created_at: Date
}

export type Sessao = ReturnType<typeof sessaoParaResposta>

function dinheiroOuNulo(valor: string | null) {
  return valor === null ? null : Number(valor)
}

// O pg devolve bigint como texto; os valores cabem no number (limite nos DTOs, ADR-009)
function sessaoParaResposta(linha: LinhaDaSessao) {
  const openingAmount = Number(linha.opening_amount)
  const countedAmount = dinheiroOuNulo(linha.counted_amount)
  const expectedAmount = dinheiroOuNulo(linha.expected_amount)
  const difference = dinheiroOuNulo(linha.difference)
  return {
    id: linha.id,
    storeId: linha.store_id,
    status: linha.status,
    user: { id: linha.user_id, name: linha.user_name },
    openingAmount,
    openingAmountFormatted: formatarDinheiro(openingAmount),
    countedAmount,
    countedAmountFormatted: countedAmount === null ? null : formatarDinheiro(countedAmount),
    expectedAmount,
    expectedAmountFormatted: expectedAmount === null ? null : formatarDinheiro(expectedAmount),
    difference,
    differenceFormatted: difference === null ? null : formatarDinheiro(difference),
    openedAt: linha.opened_at,
    openedAtFormatted: linha.opened_at_formatted,
    openedOnAnotherDay: linha.opened_on_another_day,
    closedAt: linha.closed_at,
    closedAtFormatted: linha.closed_at_formatted,
    closedBy: linha.closed_by ? { id: linha.closed_by, name: linha.closed_by_name! } : null,
  }
}

function movimentacaoParaResposta(linha: LinhaDaMovimentacao) {
  const amount = Number(linha.amount)
  return {
    id: linha.id,
    cashSessionId: linha.cash_session_id,
    type: linha.type,
    amount,
    amountFormatted: formatarDinheiro(amount),
    description: linha.description,
    user: { id: linha.user_id, name: linha.user_name },
    createdAt: linha.created_at,
  }
}

// Datas no fuso da loja (SPEC-007, "Fuso"): o texto e o "outro dia" do aviso de caixa (CA-13)
const CONSULTA_DA_SESSAO = `
  SELECT s.id, s.store_id, s.user_id, u.name AS user_name, s.status, s.opening_amount,
    s.counted_amount, s.expected_amount, s.difference, s.opened_at, s.closed_at, s.closed_by,
    f.name AS closed_by_name,
    to_char(s.opened_at AT TIME ZONE st.timezone, 'DD/MM "às" HH24:MI') AS opened_at_formatted,
    to_char(s.closed_at AT TIME ZONE st.timezone, 'DD/MM "às" HH24:MI') AS closed_at_formatted,
    (s.opened_at AT TIME ZONE st.timezone)::date < (now() AT TIME ZONE st.timezone)::date
      AS opened_on_another_day
  FROM cash_sessions s
  JOIN store_settings st ON st.store_id = s.store_id
  JOIN users u ON u.id = s.user_id
  LEFT JOIN users f ON f.id = s.closed_by`

const CONSULTA_DA_MOVIMENTACAO = `
  SELECT m.id, m.cash_session_id, m.type, m.amount, m.description, m.user_id,
    u.name AS user_name, m.request_hash, m.created_at
  FROM cash_movements m
  JOIN users u ON u.id = m.user_id`

export interface Totais {
  cashSales: number
  cashRefunds: number
  manualEntries: number
  manualWithdrawals: number
}

export interface FiltroDeSessoes {
  storeId: string
  userId?: string
  from?: string
  to?: string
}

@Injectable()
export class CashSessionsRepository {
  constructor(private readonly db: Database) {}

  async abrir(tenantId: string, storeId: string, userId: string, valorInicial: number) {
    const { rows } = await this.db.transacao().query<{ id: string }>(
      `INSERT INTO cash_sessions (tenant_id, store_id, user_id, opening_amount)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tenantId, storeId, userId, valorInicial],
    )
    return rows[0]!.id
  }

  async buscar(id: string, storeId: string) {
    const { rows } = await this.db
      .transacao()
      .query<LinhaDaSessao>(`${CONSULTA_DA_SESSAO} WHERE s.id = $1 AND s.store_id = $2`, [
        id,
        storeId,
      ])
    return rows[0] && sessaoParaResposta(rows[0])
  }

  /** Trava a sessão até o fim da transação: movimentações e fechamento passam um de cada vez. */
  async travar(id: string, storeId: string) {
    const { rows } = await this.db
      .transacao()
      .query<{ user_id: string; status: 'open' | 'closed'; opening_amount: string }>(
        `SELECT user_id, status, opening_amount FROM cash_sessions
         WHERE id = $1 AND store_id = $2 FOR UPDATE`,
        [id, storeId],
      )
    const linha = rows[0]
    return (
      linha && {
        userId: linha.user_id,
        aberta: linha.status === 'open',
        valorInicial: Number(linha.opening_amount),
      }
    )
  }

  /** Trava o caixa aberto da pessoa na loja: o fechamento simultâneo espera a venda, ou vice-versa. */
  async travarAberta(storeId: string, userId: string) {
    const { rows } = await this.db.transacao().query<{ id: string }>(
      `SELECT id FROM cash_sessions
       WHERE store_id = $1 AND user_id = $2 AND status = 'open' FOR UPDATE`,
      [storeId, userId],
    )
    return rows[0]?.id
  }

  async registrarVenda(venda: {
    tenantId: string
    sessaoId: string
    userId: string
    saleId: string
    amount: number
  }) {
    await this.db.transacao().query(
      `INSERT INTO cash_movements (tenant_id, cash_session_id, user_id, type, amount, sale_id)
       VALUES ($1, $2, $3, 'sale', $4, $5)`,
      [venda.tenantId, venda.sessaoId, venda.userId, venda.amount, venda.saleId],
    )
  }

  async aberta(storeId: string, userId: string) {
    const { rows } = await this.db.transacao().query<LinhaDaSessao>(
      `${CONSULTA_DA_SESSAO}
       WHERE s.store_id = $1 AND s.user_id = $2 AND s.status = 'open'`,
      [storeId, userId],
    )
    return rows[0] && sessaoParaResposta(rows[0])
  }

  async listar({ storeId, userId, from, to }: FiltroDeSessoes) {
    const valores: unknown[] = [storeId]
    const condicoes = ['s.store_id = $1']
    if (userId) {
      valores.push(userId)
      condicoes.push(`s.user_id = $${valores.length}`)
    }
    if (from) {
      valores.push(from)
      condicoes.push(`(s.opened_at AT TIME ZONE st.timezone)::date >= $${valores.length}::date`)
    }
    if (to) {
      valores.push(to)
      condicoes.push(`(s.opened_at AT TIME ZONE st.timezone)::date <= $${valores.length}::date`)
    }
    const { rows } = await this.db.transacao().query<LinhaDaSessao>(
      `${CONSULTA_DA_SESSAO} WHERE ${condicoes.join(' AND ')}
       ORDER BY s.opened_at DESC, s.id`,
      valores,
    )
    return rows.map(sessaoParaResposta)
  }

  async totais(id: string): Promise<Totais> {
    const { rows } = await this.db.transacao().query<Record<keyof Totais, string>>(
      `SELECT
         coalesce(sum(amount) FILTER (WHERE type = 'sale'), 0) AS "cashSales",
         coalesce(sum(amount) FILTER (WHERE type = 'refund'), 0) AS "cashRefunds",
         coalesce(sum(amount) FILTER (WHERE type = 'entry'), 0) AS "manualEntries",
         coalesce(sum(amount) FILTER (WHERE type = 'withdrawal'), 0) AS "manualWithdrawals"
       FROM cash_movements WHERE cash_session_id = $1`,
      [id],
    )
    const linha = rows[0]!
    return {
      cashSales: Number(linha.cashSales),
      cashRefunds: Number(linha.cashRefunds),
      manualEntries: Number(linha.manualEntries),
      manualWithdrawals: Number(linha.manualWithdrawals),
    }
  }

  /** PIX e cartões das vendas da sessão: só informação, não entram no dinheiro esperado. */
  async totaisSemDinheiro(id: string) {
    const { rows } = await this.db
      .transacao()
      .query<Record<'pixSales' | 'creditCardSales' | 'debitCardSales', string>>(
        `SELECT
           coalesce(sum(p.amount) FILTER (WHERE p.method = 'pix'), 0) AS "pixSales",
           coalesce(sum(p.amount) FILTER (WHERE p.method = 'credit_card'), 0) AS "creditCardSales",
           coalesce(sum(p.amount) FILTER (WHERE p.method = 'debit_card'), 0) AS "debitCardSales"
         FROM sale_payments p JOIN sales s ON s.id = p.sale_id
         WHERE s.cash_session_id = $1`,
        [id],
      )
    const linha = rows[0]!
    return {
      pixSales: Number(linha.pixSales),
      creditCardSales: Number(linha.creditCardSales),
      debitCardSales: Number(linha.debitCardSales),
    }
  }

  async fechar(id: string, fechamento: { contado: number; esperado: number; fechadoPor: string }) {
    await this.db.transacao().query(
      `UPDATE cash_sessions
       SET status = 'closed', counted_amount = $2, expected_amount = $3,
         difference = $2::bigint - $3::bigint, closed_at = now(), closed_by = $4
       WHERE id = $1 AND status = 'open'`,
      [id, fechamento.contado, fechamento.esperado, fechamento.fechadoPor],
    )
  }

  async buscarMovimentacaoPorChave(chave: string) {
    const { rows } = await this.db
      .transacao()
      .query<LinhaDaMovimentacao>(`${CONSULTA_DA_MOVIMENTACAO} WHERE m.idempotency_key = $1`, [
        chave,
      ])
    const linha = rows[0]
    return linha && { hash: linha.request_hash, movimentacao: movimentacaoParaResposta(linha) }
  }

  async movimentar(nova: {
    tenantId: string
    sessaoId: string
    userId: string
    type: TipoManual
    amount: number
    description: string
    idempotencyKey: string
    requestHash: string
  }) {
    const client = this.db.transacao()
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO cash_movements (tenant_id, cash_session_id, user_id, type, amount,
         description, idempotency_key, request_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [
        nova.tenantId,
        nova.sessaoId,
        nova.userId,
        nova.type,
        nova.amount,
        nova.description,
        nova.idempotencyKey,
        nova.requestHash,
      ],
    )
    const { rows: movimentacao } = await client.query<LinhaDaMovimentacao>(
      `${CONSULTA_DA_MOVIMENTACAO} WHERE m.id = $1`,
      [rows[0]!.id],
    )
    return movimentacaoParaResposta(movimentacao[0]!)
  }
}
