import { describe, expect, it } from 'vitest'

import { formatarDinheiro, formatarQuantidade } from './formatacao.js'

describe('formatarDinheiro', () => {
  it.each([
    [8000, 'R$ 80,00'],
    [5, 'R$ 0,05'],
    [123456789, 'R$ 1.234.567,89'],
    [0, 'R$ 0,00'],
    [-500, '-R$ 5,00'],
  ])('%i centavos viram "%s"', (centavos, texto) => {
    // Act
    const formatado = formatarDinheiro(centavos)

    // Assert
    expect(formatado).toBe(texto)
  })
})

describe('formatarQuantidade', () => {
  it('CA-12 · 5000 milésimos de un viram "5 un"', () => {
    // Act
    const formatado = formatarQuantidade(5000, 'un')

    // Assert
    expect(formatado).toBe('5 un')
  })

  it.each([
    [1250, 'kg', '1,250 kg'],
    [500, 'L', '0,500 L'],
    [1234000, 'un', '1.234 un'],
    [0, 'm', '0,000 m'],
    [-2000, 'un', '-2 un'],
    [-1500, 'kg', '-1,500 kg'],
  ] as const)('%i milésimos de %s viram "%s"', (milesimos, unidade, texto) => {
    // Act
    const formatado = formatarQuantidade(milesimos, unidade)

    // Assert
    expect(formatado).toBe(texto)
  })
})
