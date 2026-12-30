import { dividirArredondando } from '../common/calculo/dividir-arredondando.js'
import type { Desconto, FormaDePagamento, Pagamento } from './dto/venda.dto.js'

/** Centavos por unidade × milésimos da unidade; em bigint porque passa do limite do number. */
export function subtotalDoItem(precoUnitario: number, quantidade: number) {
  return dividirArredondando(BigInt(precoUnitario) * BigInt(quantidade), 1000n)
}

/** Desconto em centavos, com o percentual arredondado meio para cima. */
export function calcularDesconto(subtotal: number, desconto: Desconto | undefined) {
  if (!desconto) return 0
  if (desconto.type === 'amount') return desconto.value
  return Number(dividirArredondando(BigInt(subtotal) * BigInt(desconto.value), 100n))
}

/** O percentual é comparado como informado: o arredondamento dos centavos não conta contra ele. */
export function descontoAcimaDoLimite(
  subtotal: number,
  desconto: Desconto | undefined,
  limitePercentual: number,
) {
  if (!desconto) return false
  if (desconto.type === 'percent') return desconto.value > limitePercentual
  return BigInt(desconto.value) * 100n > BigInt(subtotal) * BigInt(limitePercentual)
}

export interface PagamentoAplicado {
  method: FormaDePagamento
  /** Parte que paga a venda, sem o troco. */
  amount: number
  receivedAmount: number | null
  changeAmount: number | null
}

type Resultado =
  | { situacao: 'aceito'; pagamentos: PagamentoAplicado[] }
  | { situacao: 'insuficiente' }
  | { situacao: 'excede' }

/** PIX e cartões valem pelo que foi informado; o dinheiro cobre o resto, e a sobra é troco. */
export function aplicarPagamentos(total: number, informados: Pagamento[]): Resultado {
  const semDinheiro = informados
    .filter(({ method }) => method !== 'cash')
    .reduce((soma, { amount }) => soma + amount, 0)
  if (semDinheiro > total) return { situacao: 'excede' }

  const faltaPagar = total - semDinheiro
  const recebido = informados.find(({ method }) => method === 'cash')?.amount ?? 0
  if (recebido < faltaPagar) return { situacao: 'insuficiente' }

  const pagamentos = informados.map(({ method, amount }) =>
    method === 'cash'
      ? { method, amount: faltaPagar, receivedAmount: amount, changeAmount: amount - faltaPagar }
      : { method, amount, receivedAmount: null, changeAmount: null },
  )
  return { situacao: 'aceito', pagamentos }
}
