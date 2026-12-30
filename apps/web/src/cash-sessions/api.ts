import { http, statusDoErro } from '../shared/api/client'
import type { Periodo } from './periodo'

interface Pessoa {
  id: string
  name: string
}

export interface SessaoDeCaixa {
  id: string
  storeId: string
  status: 'open' | 'closed'
  user: Pessoa
  openingAmount: number
  openingAmountFormatted: string
  countedAmount: number | null
  countedAmountFormatted: string | null
  expectedAmount: number | null
  expectedAmountFormatted: string | null
  difference: number | null
  differenceFormatted: string | null
  openedAt: string
  openedAtFormatted: string
  openedOnAnotherDay: boolean
  closedAt: string | null
  closedAtFormatted: string | null
  closedBy: Pessoa | null
}

/** Valores em centavos, cada um com o texto formatado pela API (ADR-009). */
export interface ResumoDoCaixa {
  cashSessionId: string
  status: 'open' | 'closed'
  openingAmountFormatted: string
  cashSalesFormatted: string
  pixSalesFormatted: string
  creditCardSalesFormatted: string
  debitCardSalesFormatted: string
  manualEntriesFormatted: string
  manualWithdrawalsFormatted: string
  cashRefundsFormatted: string
  expectedCash: number
  expectedCashFormatted: string
}

export interface DadosDaMovimentacao {
  type: 'entry' | 'withdrawal'
  amount: number
  description: string
}

/** Caixa aberto de quem está usando, na loja selecionada; `null` se não houver. */
export async function buscarCaixaAtual() {
  try {
    return (await http.get<SessaoDeCaixa>('/cash-sessions/current')).data
  } catch (falha) {
    if (statusDoErro(falha) === 404) return null
    throw falha
  }
}

/** Caixas abertos no período, em dias da loja. */
export async function listarCaixas({ from, to }: Periodo) {
  return (await http.get<SessaoDeCaixa[]>('/cash-sessions', { params: { from, to } })).data
}

export async function abrirCaixa(openingAmount: number) {
  return (await http.post<SessaoDeCaixa>('/cash-sessions', { openingAmount })).data
}

export async function buscarResumo(id: string) {
  return (await http.get<ResumoDoCaixa>(`/cash-sessions/${id}/summary`)).data
}

// A mesma chave em toda nova tentativa da mesma operação (ADR-010)
export async function movimentarCaixa(id: string, dados: DadosDaMovimentacao, chave: string) {
  await http.post(`/cash-sessions/${id}/movements`, dados, {
    headers: { 'Idempotency-Key': chave },
  })
}

export async function fecharCaixa(id: string, countedAmount: number) {
  return (await http.post<SessaoDeCaixa>(`/cash-sessions/${id}/close`, { countedAmount })).data
}
