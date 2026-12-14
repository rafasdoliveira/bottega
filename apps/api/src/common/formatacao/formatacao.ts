export type Unidade = 'un' | 'kg' | 'L' | 'm'

function milhares(inteiro: bigint) {
  return inteiro.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

// Texto pronto para a tela, junto de cada valor inteiro (ADR-009). Feito à mão, e não com o
// Intl, porque o Intl separa "R$" do número com um espaço não separável
export function formatarDinheiro(centavos: number | bigint) {
  const valor = BigInt(centavos)
  const sinal = valor < 0n ? '-' : ''
  const absoluto = valor < 0n ? -valor : valor
  const decimais = (absoluto % 100n).toString().padStart(2, '0')
  return `${sinal}R$ ${milhares(absoluto / 100n)},${decimais}`
}

export function formatarQuantidade(milesimos: number | bigint, unidade: Unidade) {
  const valor = BigInt(milesimos)
  const sinal = valor < 0n ? '-' : ''
  const absoluto = valor < 0n ? -valor : valor
  const inteiro = milhares(absoluto / 1000n)
  if (unidade === 'un') return `${sinal}${inteiro} un`
  const decimais = (absoluto % 1000n).toString().padStart(3, '0')
  return `${sinal}${inteiro},${decimais} ${unidade}`
}
