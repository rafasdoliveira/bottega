import { describe, expect, it } from 'vitest'

import {
  aplicarPagamentos,
  calcularDesconto,
  descontoAcimaDoLimite,
  subtotalDoItem,
} from './calculo-da-venda.js'

describe('subtotalDoItem', () => {
  it('multiplica o preço pela quantidade em milésimos', () => {
    // Act
    const subtotal = subtotalDoItem(1000, 2000)

    // Assert
    expect(subtotal).toBe(2000n)
  })

  it('arredonda meio centavo para cima na quantidade fracionada', () => {
    // Act
    const subtotal = subtotalDoItem(999, 1500)

    // Assert
    expect(subtotal).toBe(1499n)
  })

  it('não perde precisão quando o produto passa do inteiro exato do JavaScript', () => {
    // Act
    const subtotal = subtotalDoItem(999_999_999_999, 999_999_999_999)

    // Assert
    expect(subtotal).toBe(999_999_999_998_000_000_000n)
  })
})

describe('calcularDesconto', () => {
  it('CA-4 · 10% sobre R$ 100,00 dá R$ 10,00', () => {
    // Act
    const desconto = calcularDesconto(10000, { type: 'percent', value: 10 })

    // Assert
    expect(desconto).toBe(1000)
  })

  it('arredonda meio centavo para cima no percentual', () => {
    // Act
    const desconto = calcularDesconto(105, { type: 'percent', value: 10 })

    // Assert
    expect(desconto).toBe(11)
  })

  it('usa o valor informado no desconto em valor', () => {
    // Act
    const desconto = calcularDesconto(10000, { type: 'amount', value: 1500 })

    // Assert
    expect(desconto).toBe(1500)
  })

  it('sem desconto, devolve zero', () => {
    // Act
    const desconto = calcularDesconto(10000, undefined)

    // Assert
    expect(desconto).toBe(0)
  })
})

describe('descontoAcimaDoLimite', () => {
  it.each([
    { caso: 'percentual igual ao limite', desconto: { type: 'percent', value: 10 }, acima: false },
    { caso: 'percentual acima do limite', desconto: { type: 'percent', value: 11 }, acima: true },
    { caso: 'valor igual ao limite', desconto: { type: 'amount', value: 1000 }, acima: false },
    { caso: 'valor um centavo acima', desconto: { type: 'amount', value: 1001 }, acima: true },
  ] as const)('$caso', ({ desconto, acima }) => {
    // Act
    const resultado = descontoAcimaDoLimite(10000, desconto, 10)

    // Assert
    expect(resultado).toBe(acima)
  })

  it('o arredondamento do percentual não conta como desconto acima do limite', () => {
    // Act
    const resultado = descontoAcimaDoLimite(105, { type: 'percent', value: 10 }, 10)

    // Assert
    expect(resultado).toBe(false)
  })
})

describe('aplicarPagamentos', () => {
  it('CA-6 · R$ 100,00 em dinheiro numa venda de R$ 80,00 aplica 8000 com troco 2000', () => {
    // Act
    const resultado = aplicarPagamentos(8000, [{ method: 'cash', amount: 10000 }])

    // Assert
    expect(resultado).toEqual({
      situacao: 'aceito',
      pagamentos: [{ method: 'cash', amount: 8000, receivedAmount: 10000, changeAmount: 2000 }],
    })
  })

  it('o dinheiro cobre só o que falta, mesmo informado antes do PIX', () => {
    // Act
    const resultado = aplicarPagamentos(8000, [
      { method: 'cash', amount: 4000 },
      { method: 'pix', amount: 5000 },
    ])

    // Assert
    expect(resultado).toEqual({
      situacao: 'aceito',
      pagamentos: [
        { method: 'cash', amount: 3000, receivedAmount: 4000, changeAmount: 1000 },
        { method: 'pix', amount: 5000, receivedAmount: null, changeAmount: null },
      ],
    })
  })

  it('CA-7 · soma abaixo do total não cobre a venda', () => {
    // Act
    const resultado = aplicarPagamentos(8000, [
      { method: 'pix', amount: 5000 },
      { method: 'cash', amount: 2999 },
    ])

    // Assert
    expect(resultado).toEqual({ situacao: 'insuficiente' })
  })

  it('CA-18 · PIX e cartões somados acima do total são recusados', () => {
    // Act
    const resultado = aplicarPagamentos(8000, [
      { method: 'pix', amount: 5000 },
      { method: 'debit_card', amount: 3001 },
    ])

    // Assert
    expect(resultado).toEqual({ situacao: 'excede' })
  })
})
