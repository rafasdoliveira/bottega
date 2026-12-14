import { describe, expect, it } from 'vitest'

import { custoMedioEmCentavos, novoCustoMedio } from './custo-medio.js'

describe('novoCustoMedio', () => {
  it('CA-3 · sem saldo, o custo médio é o custo total dividido pela quantidade', () => {
    // Act
    const custo = novoCustoMedio({ saldo: 0, custoMedio: 0, quantidade: 4000, custoTotal: 2000 })

    // Assert
    expect(custo).toBe(50000)
  })

  it('CA-11 · nova entrada com o mesmo custo unitário mantém 33333, sem diferença acumulada', () => {
    // Act
    const custo = novoCustoMedio({
      saldo: 3000,
      custoMedio: 33333,
      quantidade: 3000,
      custoTotal: 1000,
    })

    // Assert
    expect(custo).toBe(33333)
  })

  it('com saldo negativo, o custo médio é o custo unitário da entrada', () => {
    // Act
    const custo = novoCustoMedio({
      saldo: -2000,
      custoMedio: 70000,
      quantidade: 5000,
      custoTotal: 5000,
    })

    // Assert
    expect(custo).toBe(100000)
  })

  it('CA-17 · devolução de 2 un a R$ 30,00 sobre 10 un a R$ 20,00 resulta em 216667', () => {
    // Act
    const custo = novoCustoMedio({
      saldo: 10000,
      custoMedio: 200000,
      quantidade: 2000,
      custoTotal: 2 * 3000,
    })

    // Assert
    expect(custo).toBe(216667)
  })

  it('arredonda meio para cima', () => {
    // Act
    const custo = novoCustoMedio({ saldo: 0, custoMedio: 0, quantidade: 2000, custoTotal: 1 })

    // Assert
    expect(custo).toBe(50)
  })

  it('não perde precisão com valores acima do limite seguro do number nas contas', () => {
    // Act
    const custo = novoCustoMedio({
      saldo: 9_000_000_000,
      custoMedio: 99_999_999,
      quantidade: 1000,
      custoTotal: 1,
    })

    // Assert
    expect(custo).toBe(99_999_988)
  })
})

describe('custoMedioEmCentavos', () => {
  it('arredonda 33333 para 333 centavos', () => {
    // Act
    const centavos = custoMedioEmCentavos(33333)

    // Assert
    expect(centavos).toBe(333)
  })

  it('arredonda 216650 meio para cima, para 2167 centavos', () => {
    // Act
    const centavos = custoMedioEmCentavos(216650)

    // Assert
    expect(centavos).toBe(2167)
  })
})
