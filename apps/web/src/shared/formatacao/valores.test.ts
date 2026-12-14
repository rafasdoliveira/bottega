import { describe, expect, it } from 'vitest'

import { centavosParaTexto, milesimosParaTexto, paraCentavos, paraMilesimos } from './valores'

describe('paraCentavos', () => {
  it.each([
    ['18,90', 1890],
    ['18.90', 1890],
    ['18', 1800],
    ['0,5', 50],
    ['1.234,56', 123456],
    [' R$ 7,00 ', 700],
    ['0', 0],
  ])('"%s" vira %i centavos', (texto, centavos) => {
    // Act
    const resultado = paraCentavos(texto)

    // Assert
    expect(resultado).toBe(centavos)
  })

  it.each(['', '-1', '1,234', 'abc', '1,2,3'])('"%s" não é um preço', (texto) => {
    // Act
    const resultado = paraCentavos(texto)

    // Assert
    expect(resultado).toBeNull()
  })
})

describe('paraMilesimos', () => {
  it.each([
    ['5', 5000],
    ['1,250', 1250],
    ['0,5', 500],
    ['2.5', 2500],
    ['', 0],
  ])('"%s" vira %i milésimos', (texto, milesimos) => {
    // Act
    const resultado = paraMilesimos(texto)

    // Assert
    expect(resultado).toBe(milesimos)
  })

  it.each(['-1', '1,2345', 'x'])('"%s" não é uma quantidade', (texto) => {
    // Act
    const resultado = paraMilesimos(texto)

    // Assert
    expect(resultado).toBeNull()
  })
})

describe('de volta para o campo', () => {
  it('centavos viram o texto do campo de preço', () => {
    // Act
    const texto = centavosParaTexto(123405)

    // Assert
    expect(texto).toBe('1234,05')
  })

  it('milésimos viram o texto do campo de quantidade, sem zeros à direita', () => {
    // Act
    const texto = [milesimosParaTexto(5000), milesimosParaTexto(1250), milesimosParaTexto(500)]

    // Assert
    expect(texto).toEqual(['5', '1,25', '0,5'])
  })
})
