import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { simularApi } from '../test/http-falso'
import { LoginPage } from './LoginPage'

describe('LoginPage', () => {
  it('CA-15 · com e-mail ou senha errados, exibe "E-mail ou senha incorretos"', async () => {
    // Arrange
    simularApi({
      'POST /auth/login': {
        status: 401,
        data: { statusCode: 401, message: 'E-mail ou senha incorretos' },
      },
    })
    render(<LoginPage aoEntrar={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('E-mail'), 'pessoa@exemplo.test')
    await userEvent.type(screen.getByLabelText('Senha'), 'Senha@Errada1')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos')
  })

  it('com as credenciais certas, avisa que entrou', async () => {
    // Arrange
    simularApi({ 'POST /auth/login': { status: 200, data: { accessToken: 'token' } } })
    const aoEntrar = vi.fn()
    render(<LoginPage aoEntrar={aoEntrar} />)
    await userEvent.type(screen.getByLabelText('E-mail'), 'pessoa@exemplo.test')
    await userEvent.type(screen.getByLabelText('Senha'), 'Senha@Certa1')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    // Assert
    await vi.waitFor(() => expect(aoEntrar).toHaveBeenCalledOnce())
  })

  it('sem e-mail válido, mostra o erro do campo e não chama a API', async () => {
    // Arrange
    const recebidas = simularApi({})
    render(<LoginPage aoEntrar={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Senha'), 'Senha@Certa1')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    // Assert
    expect(await screen.findByText('Informe um e-mail válido')).toBeInTheDocument()
    expect(recebidas).toHaveLength(0)
  })
})
