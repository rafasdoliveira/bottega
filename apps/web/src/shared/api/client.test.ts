import { beforeEach, describe, expect, it, vi } from 'vitest'

import { simularApi } from '../../test/http-falso'
import { definirTokenDeAcesso, http, quandoPerderSessao } from './client'

describe('cliente HTTP', () => {
  beforeEach(() => {
    definirTokenDeAcesso('token-vencido')
  })

  it('CA-9 · com o token vencido, renova por /auth/refresh e repete a chamada com o token novo', async () => {
    // Arrange
    const sessaoPerdida = vi.fn()
    quandoPerderSessao(sessaoPerdida)
    const recebidas = simularApi({
      'GET /stores/1': (config) =>
        config.headers.Authorization === 'Bearer token-novo'
          ? { status: 200, data: { id: '1', name: 'Loja Fictícia' } }
          : {
              status: 401,
              data: { statusCode: 401, message: 'Sua sessão expirou. Entre novamente.' },
            },
      'POST /auth/refresh': { status: 200, data: { accessToken: 'token-novo' } },
    })

    // Act
    const resposta = await http.get('/stores/1')

    // Assert
    expect(resposta.data).toEqual({ id: '1', name: 'Loja Fictícia' })
    expect(recebidas.map((r) => `${r.method?.toUpperCase()} ${r.url}`)).toEqual([
      'GET /stores/1',
      'POST /auth/refresh',
      'GET /stores/1',
    ])
    expect(sessaoPerdida).not.toHaveBeenCalled()
  })

  it('CA-8 · sem refresh token válido, avisa que a sessão acabou', async () => {
    // Arrange
    const sessaoPerdida = vi.fn()
    quandoPerderSessao(sessaoPerdida)
    simularApi({
      'GET /stores/1': { status: 401, data: { statusCode: 401, message: 'Sua sessão expirou.' } },
      'POST /auth/refresh': {
        status: 401,
        data: { statusCode: 401, message: 'Sua sessão expirou.' },
      },
    })

    // Act
    await http.get('/stores/1').catch(() => undefined)

    // Assert
    expect(sessaoPerdida).toHaveBeenCalledOnce()
  })

  it('duas chamadas que recebem 401 juntas renovam a sessão uma vez só', async () => {
    // Arrange
    const recebidas = simularApi({
      'GET /stores/1': (config) =>
        config.headers.Authorization === 'Bearer token-novo'
          ? { status: 200, data: {} }
          : { status: 401, data: { statusCode: 401, message: 'Sua sessão expirou.' } },
      'POST /auth/refresh': { status: 200, data: { accessToken: 'token-novo' } },
    })

    // Act
    await Promise.all([http.get('/stores/1'), http.get('/stores/1')])

    // Assert
    expect(recebidas.filter((r) => r.url === '/auth/refresh')).toHaveLength(1)
  })

  it('a chamada repetida que recebe 401 de novo não renova outra vez', async () => {
    // Arrange
    quandoPerderSessao(vi.fn())
    const recebidas = simularApi({
      'GET /stores/1': { status: 401, data: { statusCode: 401, message: 'Sua sessão expirou.' } },
      'POST /auth/refresh': { status: 200, data: { accessToken: 'token-novo' } },
    })

    // Act
    await http.get('/stores/1').catch(() => undefined)

    // Assert
    expect(recebidas.filter((r) => r.url === '/auth/refresh')).toHaveLength(1)
  })
})
