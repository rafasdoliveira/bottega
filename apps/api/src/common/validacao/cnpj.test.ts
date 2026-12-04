import { describe, expect, it } from 'vitest'

import { cnpjValido } from './cnpj.js'

describe('cnpjValido', () => {
  it('aceita CNPJ com os dígitos verificadores certos', () => {
    // Act
    const valido = cnpjValido('11222333000181')

    // Assert
    expect(valido).toBe(true)
  })

  it.each([
    ['11222333000182', 'dígito verificador errado'],
    ['11111111111111', 'todos os dígitos iguais'],
    ['1122233300018', '13 dígitos'],
    ['11.222.333/0001-81', 'com máscara'],
  ])('CA-7 · recusa "%s" (%s)', (cnpj) => {
    // Act
    const valido = cnpjValido(cnpj)

    // Assert
    expect(valido).toBe(false)
  })
})
