import { registerDecorator, type ValidationOptions } from 'class-validator'

function digitoVerificador(base: string) {
  const pesos =
    base.length === 12
      ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
      : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const soma = [...base].reduce((total, digito, i) => total + Number(digito) * pesos[i]!, 0)
  const resto = soma % 11
  return resto < 2 ? 0 : 11 - resto
}

/** Só dígitos: 14, com os dois verificadores certos e não todos iguais. */
export function cnpjValido(cnpj: string) {
  if (!/^\d{14}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false
  const primeiro = digitoVerificador(cnpj.slice(0, 12))
  const segundo = digitoVerificador(cnpj.slice(0, 12) + primeiro)
  return cnpj.endsWith(`${primeiro}${segundo}`)
}

export function IsCnpj(opcoes?: ValidationOptions) {
  return (alvo: object, propriedade: string) => {
    registerDecorator({
      name: 'isCnpj',
      target: alvo.constructor,
      propertyName: propriedade,
      options: opcoes,
      validator: { validate: (valor: unknown) => typeof valor === 'string' && cnpjValido(valor) },
    })
  }
}
