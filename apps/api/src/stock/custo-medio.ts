/** Divisão de inteiros não negativos, arredondada meio para cima. */
function dividirArredondando(dividendo: bigint, divisor: bigint) {
  return (2n * dividendo + divisor) / (2n * divisor)
}

const MILESIMOS_POR_UNIDADE = 1000n
const CENTESIMOS_POR_CENTAVO = 100n

export interface Entrada {
  /** Saldo antes da entrada, em milésimos da unidade (pode ser negativo). */
  saldo: number
  /** Custo médio vigente, em centésimos de centavo por unidade. */
  custoMedio: number
  /** Quantidade que entra, em milésimos da unidade (maior que zero). */
  quantidade: number
  /** Custo total da entrada, em centavos. */
  custoTotal: number
}

/**
 * Custo médio ponderado depois de uma entrada, em centésimos de centavo (SPEC-003, ADR-009).
 * É a função única do cálculo: entradas e devoluções de venda (SPEC-006) passam por ela.
 * As contas são em bigint porque saldo × custo passa do limite seguro do number.
 */
export function novoCustoMedio({ saldo, custoMedio, quantidade, custoTotal }: Entrada) {
  const custoDaEntrada = BigInt(custoTotal) * CENTESIMOS_POR_CENTAVO * MILESIMOS_POR_UNIDADE
  // Saldo zero ou negativo não tem valor a ponderar: vale o custo unitário da entrada (CA-16)
  if (saldo <= 0) return Number(dividirArredondando(custoDaEntrada, BigInt(quantidade)))
  const valorDoSaldo = BigInt(saldo) * BigInt(custoMedio)
  return Number(
    dividirArredondando(valorDoSaldo + custoDaEntrada, BigInt(saldo) + BigInt(quantidade)),
  )
}

/** Custo médio em centavos, meio para cima: para exibir e para copiar para a venda. */
export function custoMedioEmCentavos(custoMedio: number) {
  return Number(dividirArredondando(BigInt(custoMedio), CENTESIMOS_POR_CENTAVO))
}
