import { afterEach, describe, expect, it, vi } from 'vitest'

import { novaChaveDeIdempotencia } from './idempotencia'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('novaChaveDeIdempotencia', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('gera um UUID v4 também sem o crypto.randomUUID, que falta fora de HTTPS', () => {
    // Arrange
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })

    // Act
    const chave = novaChaveDeIdempotencia()

    // Assert
    expect(chave).toMatch(UUID_V4)
  })

  it('gera uma chave diferente a cada chamada', () => {
    // Act
    const chaves = new Set(Array.from({ length: 50 }, () => novaChaveDeIdempotencia()))

    // Assert
    expect(chaves.size).toBe(50)
  })
})
