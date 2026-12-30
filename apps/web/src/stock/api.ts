import { http } from '../shared/api/client'

export interface Movimentacao {
  id: string
  productId: string
  type: 'entry' | 'adjustment' | 'sale'
  quantity: number
  quantityFormatted: string
  totalCost: number | null
  totalCostFormatted: string | null
  stockBefore: number
  stockBeforeFormatted: string
  stockAfter: number
  stockAfterFormatted: string
  averageCost: number
  averageCostFormatted: string
  reason: string | null
  user: { id: string; name: string }
  createdAt: string
}

/** Quantidade em milésimos da unidade e custo total em centavos (ADR-009). */
export interface DadosDaEntrada {
  productId: string
  quantity: number
  totalCost: number
}

/** Quantidade com sinal: negativa tira do saldo. */
export interface DadosDoAjuste {
  productId: string
  quantity: number
  reason: string
}

// A mesma chave em toda nova tentativa da mesma operação (ADR-010)
function comChave(chave: string) {
  return { headers: { 'Idempotency-Key': chave } }
}

export async function registrarEntrada(dados: DadosDaEntrada, chave: string) {
  return (await http.post<Movimentacao>('/stock/entries', dados, comChave(chave))).data
}

export async function registrarAjuste(dados: DadosDoAjuste, chave: string) {
  return (await http.post<Movimentacao>('/stock/adjustments', dados, comChave(chave))).data
}

export async function listarMovimentacoes(productId: string) {
  return (await http.get<Movimentacao[]>(`/products/${productId}/stock-movements`)).data
}
