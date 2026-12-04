import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from './App'
import { definirTokenDeAcesso, http } from './shared/api/client'
import { simularApi } from './test/http-falso'

const perfil = {
  user: {
    id: 'u1',
    name: 'Pessoa Fictícia',
    email: 'pessoa@exemplo.test',
    mustChangePassword: false,
  },
  tenant: { id: 't1', name: 'Empresa Fictícia' },
  role: 'admin',
  stores: [{ id: 's1', name: 'Loja Centro' }],
}

describe('App', () => {
  beforeEach(() => {
    definirTokenDeAcesso('token')
  })

  it('com sessão válida, mostra a empresa e a loja selecionada', async () => {
    // Arrange
    simularApi({ 'GET /auth/me': { status: 200, data: perfil } })

    // Act
    render(<App />)

    // Assert
    expect(await screen.findByRole('heading', { name: 'Empresa Fictícia' })).toBeInTheDocument()
    expect(screen.getByText('Loja Centro')).toBeInTheDocument()
  })

  it('CA-3 · vínculo inativado exibe "Você não tem acesso a esta empresa"', async () => {
    // Arrange
    simularApi({
      'GET /auth/me': {
        status: 403,
        data: { statusCode: 403, message: 'Você não tem acesso a esta empresa' },
      },
    })

    // Act
    render(<App />)

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('Você não tem acesso a esta empresa')
  })

  it('CA-8 · sem token de acesso nem refresh token válidos, leva ao login', async () => {
    // Arrange
    simularApi({
      'GET /auth/me': { status: 401, data: { statusCode: 401, message: 'Sua sessão expirou.' } },
      'POST /auth/refresh': {
        status: 401,
        data: { statusCode: 401, message: 'Sua sessão expirou.' },
      },
    })

    // Act
    render(<App />)

    // Assert
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
  })
})

describe('App, ao sair', () => {
  beforeEach(() => {
    definirTokenDeAcesso('token')
  })

  it('a próxima pessoa a entrar não herda a loja de quem saiu', async () => {
    // Arrange
    const recebidas = simularApi({
      'GET /auth/me': { status: 200, data: perfil },
      'POST /auth/logout': { status: 204 },
      'POST /auth/login': { status: 200, data: { accessToken: 'token-de-outra-pessoa' } },
    })
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Sair' }))
    await userEvent.type(await screen.findByLabelText('E-mail'), 'outra@exemplo.test')
    await userEvent.type(screen.getByLabelText('Senha'), 'Senha@Certa1')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    // Assert
    await vi.waitFor(() => expect(recebidas.filter((r) => r.url === '/auth/me')).toHaveLength(2))
    const ultimoPerfil = recebidas.filter((r) => r.url === '/auth/me').at(-1)
    expect(ultimoPerfil?.headers['X-Store-Id']).toBeUndefined()
  })
})

describe('App, com mais de uma loja', () => {
  beforeEach(() => {
    definirTokenDeAcesso('token')
  })

  it('CA-4 · depois de selecionar uma loja, as chamadas seguintes vão com o X-Store-Id dela', async () => {
    // Arrange
    const recebidas = simularApi({
      'GET /auth/me': {
        status: 200,
        data: {
          ...perfil,
          stores: [
            { id: 's1', name: 'Loja Centro' },
            { id: 's2', name: 'Loja Norte' },
          ],
        },
      },
      'GET /stores/s2': { status: 200, data: { id: 's2', name: 'Loja Norte' } },
    })
    render(<App />)
    await userEvent.selectOptions(await screen.findByLabelText('Loja'), 'Loja Norte')

    // Act
    await http.get('/stores/s2')

    // Assert
    expect(recebidas.at(-1)?.headers['X-Store-Id']).toBe('s2')
  })
})
