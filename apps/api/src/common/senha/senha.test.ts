import { describe, expect, it } from 'vitest'

import { atendePoliticaDeSenha, gerarSenhaProvisoria } from './senha.js'

describe('política de senha', () => {
  it.each([
    ['Ab@1234', 'menos de 8 caracteres'],
    ['abcdef@1', 'sem maiúscula'],
    ['ABCDEF@1', 'sem minúscula'],
    ['Abcdefg1', 'sem caractere especial'],
  ])('CA-13 · recusa "%s" (%s)', (senha) => {
    // Act
    const atende = atendePoliticaDeSenha(senha)

    // Assert
    expect(atende).toBe(false)
  })

  it('aceita senha com 8 caracteres, maiúscula, minúscula e especial', () => {
    // Act
    const atende = atendePoliticaDeSenha('Abcdef@1')

    // Assert
    expect(atende).toBe(true)
  })

  it('CA-10 · a senha provisória gerada atende à política', () => {
    // Act
    const senhas = Array.from({ length: 200 }, gerarSenhaProvisoria)

    // Assert
    expect(senhas.every(atendePoliticaDeSenha)).toBe(true)
  })
})
