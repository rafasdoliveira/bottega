import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { simularApi } from '../test/http-falso'
import { TrocarSenhaPage } from './TrocarSenhaPage'

describe('TrocarSenhaPage', () => {
  it('CA-13 · nova senha fora da política exibe a mensagem da política e não chama a API', async () => {
    // Arrange
    const recebidas = simularApi({})
    render(<TrocarSenhaPage aoTrocar={vi.fn()} aoSair={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Senha atual'), 'Provisoria@1')
    await userEvent.type(screen.getByLabelText('Nova senha'), 'semmaiuscula@1')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Trocar senha' }))

    // Assert
    expect(
      await screen.findByText(
        'A senha deve ter no mínimo 8 caracteres, com letras maiúsculas, minúsculas e um caractere especial',
      ),
    ).toBeInTheDocument()
    expect(recebidas).toHaveLength(0)
  })

  it('CA-12 · com a nova senha aceita, segue para o sistema', async () => {
    // Arrange
    simularApi({ 'POST /auth/change-password': { status: 204 } })
    const aoTrocar = vi.fn()
    render(<TrocarSenhaPage aoTrocar={aoTrocar} aoSair={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Senha atual'), 'Provisoria@1')
    await userEvent.type(screen.getByLabelText('Nova senha'), 'NovaSenha@2026')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Trocar senha' }))

    // Assert
    await vi.waitFor(() => expect(aoTrocar).toHaveBeenCalledOnce())
  })

  it('quem não sabe a senha provisória pode sair', async () => {
    // Arrange
    const aoSair = vi.fn()
    render(<TrocarSenhaPage aoTrocar={vi.fn()} aoSair={aoSair} />)

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }))

    // Assert
    expect(aoSair).toHaveBeenCalledOnce()
  })
})
