import { describe, expect, it } from 'vitest'

import { periodoCompleto, ultimos30Dias } from './periodo'

describe('ultimos30Dias', () => {
  it('vai de hoje menos 29 dias até hoje, atravessando o ano', () => {
    // Arrange
    const agora = new Date('2027-01-10T15:00:00Z')

    // Act
    const periodo = ultimos30Dias('America/Sao_Paulo', agora)

    // Assert
    expect(periodo).toEqual({ from: '2026-12-12', to: '2027-01-10' })
  })

  it('usa o dia do fuso da loja, não o de UTC', () => {
    // Arrange
    const agora = new Date('2026-12-15T02:30:00Z')

    // Act
    const periodo = ultimos30Dias('America/Manaus', agora)

    // Assert
    expect(periodo).toEqual({ from: '2026-11-15', to: '2026-12-14' })
  })

  it('fuso que o navegador não conhece cai no fuso do aparelho', () => {
    // Arrange
    const agora = new Date(2026, 11, 14, 12)

    // Act
    const periodo = ultimos30Dias('America/Inexistente', agora)

    // Assert
    expect(periodo).toEqual({ from: '2026-11-15', to: '2026-12-14' })
  })
})

describe('periodoCompleto', () => {
  it.each([
    ['as duas datas', '2026-10-01', true],
    ['data vazia', '', false],
    ['ano com um dígito', '0002-10-01', false],
    ['ano com três dígitos', '0202-10-01', false],
  ])('%s', (_caso, from, esperado) => {
    // Act
    const completo = periodoCompleto({ from, to: '2026-10-31' })

    // Assert
    expect(completo).toBe(esperado)
  })
})
