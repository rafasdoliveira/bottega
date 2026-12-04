import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { simularApi } from '../test/http-falso'
import { renderizarComConsultas } from '../test/renderizar'
import { UsuariosPage } from './UsuariosPage'

const lojas = [{ id: 's1', name: 'Loja Centro' }]
const admin = {
  id: 'u1',
  name: 'Ana',
  email: 'ana@exemplo.test',
  role: 'admin',
  status: 'active',
  stores: [],
}

async function cadastrarOperador() {
  await userEvent.type(await screen.findByLabelText('Nome'), 'Bruno')
  await userEvent.type(screen.getByLabelText('E-mail'), 'bruno@exemplo.test')
  await userEvent.click(screen.getByLabelText('Loja Centro'))
  await userEvent.click(screen.getByRole('button', { name: 'Cadastrar usuário' }))
}

const respostaDoCadastro = {
  status: 201,
  data: {
    id: 'u2',
    name: 'Bruno',
    email: 'bruno@exemplo.test',
    role: 'operator',
    status: 'active',
    stores: lojas,
    temporaryPassword: 'Prov@2026xyz',
  },
}

describe('UsuariosPage', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  it('CA-10 · depois do cadastro, exibe a senha provisória com a ação "Copiar senha"', async () => {
    // Arrange
    simularApi({ 'GET /users': { status: 200, data: [admin] }, 'POST /users': respostaDoCadastro })
    renderizarComConsultas(<UsuariosPage lojas={lojas} />)

    // Act
    await cadastrarOperador()

    // Assert
    const painel = await screen.findByRole('region', { name: 'Senha provisória' })
    expect(painel).toHaveTextContent('Prov@2026xyz')
    expect(screen.getByRole('button', { name: 'Copiar senha' })).toBeInTheDocument()
  })

  it('CA-10 · "Copiar senha" leva a senha provisória para a área de transferência', async () => {
    // Arrange
    const copiar = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: copiar },
      configurable: true,
    })
    simularApi({ 'GET /users': { status: 200, data: [admin] }, 'POST /users': respostaDoCadastro })
    renderizarComConsultas(<UsuariosPage lojas={lojas} />)
    await cadastrarOperador()

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Copiar senha' }))

    // Assert
    expect(copiar).toHaveBeenCalledWith('Prov@2026xyz')
  })

  it('quando o navegador recusa a cópia, orienta copiar à mão', async () => {
    // Arrange
    const copiar = vi.fn().mockRejectedValue(new Error('negado'))
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: copiar },
      configurable: true,
    })
    simularApi({ 'GET /users': { status: 200, data: [admin] }, 'POST /users': respostaDoCadastro })
    renderizarComConsultas(<UsuariosPage lojas={lojas} />)
    await cadastrarOperador()

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Copiar senha' }))

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível copiar. Selecione a senha e copie à mão.',
    )
  })

  it('CA-10 · ao fechar, a senha provisória some da tela', async () => {
    // Arrange
    simularApi({ 'GET /users': { status: 200, data: [admin] }, 'POST /users': respostaDoCadastro })
    renderizarComConsultas(<UsuariosPage lojas={lojas} />)
    await cadastrarOperador()

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Fechar' }))

    // Assert
    expect(screen.queryByText('Prov@2026xyz')).not.toBeInTheDocument()
  })

  it('CA-16 · ao tentar se inativar sendo o único administrador, exibe a mensagem da API', async () => {
    // Arrange
    simularApi({
      'GET /users': { status: 200, data: [admin] },
      'PATCH /users/u1': {
        status: 422,
        data: {
          statusCode: 422,
          message: 'A empresa precisa de pelo menos um administrador ativo',
        },
      },
    })
    renderizarComConsultas(<UsuariosPage lojas={lojas} />)

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Inativar Ana' }))

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A empresa precisa de pelo menos um administrador ativo',
    )
  })
})
