// Só converte o texto digitado nos inteiros da API (ADR-009), por manipulação de texto: o
// frontend não faz conta com dinheiro, e o texto exibido vem pronto da API (`*Formatted`)

function normalizar(texto: string) {
  const limpo = texto.replace(/R\$|\s/g, '')
  // Com vírgula, o ponto é separador de milhar (1.234,56); sem ela, o ponto é o decimal
  return limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo
}

function paraInteiro(texto: string, casas: number) {
  const numero = normalizar(texto)
  const partes = /^(\d+)(?:\.(\d+))?$/.exec(numero)
  if (!partes || (partes[2] ?? '').length > casas) return null
  const decimais = (partes[2] ?? '').padEnd(casas, '0')
  return Number(`${partes[1]}${decimais}`)
}

/** Preço digitado em reais ("18,90") para centavos (1890); `null` se não for um preço. */
export function paraCentavos(texto: string) {
  return paraInteiro(texto, 2)
}

/** Quantidade digitada ("1,250") para milésimos (1250); vazio vale zero. */
export function paraMilesimos(texto: string) {
  return texto.trim() === '' ? 0 : paraInteiro(texto, 3)
}

function comVirgula(valor: number, casas: number) {
  const digitos = String(valor).padStart(casas + 1, '0')
  return `${digitos.slice(0, -casas)},${digitos.slice(-casas)}`
}

export function centavosParaTexto(centavos: number) {
  return comVirgula(centavos, 2)
}

export function milesimosParaTexto(milesimos: number) {
  return comVirgula(milesimos, 3).replace(/,?0+$/, '')
}
