export interface Periodo {
  /** Dias no formato AAAA-MM-DD, os dois incluídos. */
  from: string
  to: string
}

const UM_DIA = 24 * 60 * 60 * 1000

function diaNoFuso(fuso: string | undefined, agora: Date) {
  // O formato de data da Suécia é AAAA-MM-DD
  try {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: fuso }).format(agora)
  } catch {
    // Navegador antigo pode não conhecer um fuso que a API aceitou: vale o do aparelho
    return new Intl.DateTimeFormat('sv-SE').format(agora)
  }
}

/** De hoje menos 29 dias até hoje; "hoje" é o dia no fuso da loja (SPEC-007, "Fuso"). */
export function ultimos30Dias(fuso: string | undefined, agora = new Date()): Periodo {
  const to = diaNoFuso(fuso, agora)
  const from = new Date(Date.parse(to) - 29 * UM_DIA).toISOString().slice(0, 10)
  return { from, to }
}

/** Falso com data apagada ou com o ano ainda pela metade (o navegador informa 0002 ao digitar 2026). */
export function periodoCompleto({ from, to }: Periodo) {
  return from >= '1000' && to >= '1000'
}
