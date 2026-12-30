/** Divisão de inteiros não negativos, arredondada meio para cima: a função única do ADR-009. */
export function dividirArredondando(dividendo: bigint, divisor: bigint) {
  return (2n * dividendo + divisor) / (2n * divisor)
}
