import { render, screen, within } from '@testing-library/react'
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

describe('App, menu por papel', () => {
  beforeEach(() => {
    definirTokenDeAcesso('token')
  })

  it('CA-5 · operador vê no menu só PDV, Caixa, Produtos e Vendas', async () => {
    // Arrange
    simularApi({ 'GET /auth/me': { status: 200, data: { ...perfil, role: 'operator' } } })

    // Act
    render(<App />)

    // Assert
    const menu = await screen.findByRole('navigation', { name: 'Módulos' })
    expect(
      within(menu)
        .getAllByRole('button')
        .map((item) => item.textContent)
        .sort(),
    ).toEqual(['Caixa', 'PDV', 'Produtos', 'Vendas'])
  })

  it('administrador vê também Estoque, Relatórios, Configurações e Usuários', async () => {
    // Arrange
    simularApi({ 'GET /auth/me': { status: 200, data: perfil } })

    // Act
    render(<App />)

    // Assert
    const menu = await screen.findByRole('navigation', { name: 'Módulos' })
    expect(within(menu).getAllByRole('button')).toHaveLength(8)
  })

  it('o item Produtos do menu abre o catálogo da loja selecionada', async () => {
    // Arrange
    simularApi({
      'GET /auth/me': { status: 200, data: perfil },
      'GET /products': { status: 200, data: [] },
      'GET /categories': { status: 200, data: [] },
    })
    render(<App />)

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Produtos' }))

    // Assert
    expect(await screen.findByText('Nenhum produto cadastrado')).toBeInTheDocument()
  })

  it('o item Caixa do menu abre o caixa da loja selecionada', async () => {
    // Arrange
    simularApi({
      'GET /auth/me': { status: 200, data: perfil },
      'GET /cash-sessions/current': {
        status: 404,
        data: { statusCode: 404, message: 'Nenhum caixa aberto' },
      },
      'GET /cash-sessions': { status: 200, data: [] },
    })
    render(<App />)

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Caixa' }))

    // Assert
    expect(await screen.findByText('Nenhum caixa aberto')).toBeInTheDocument()
  })

  it('o item Estoque do menu abre o estoque da loja selecionada', async () => {
    // Arrange
    simularApi({
      'GET /auth/me': { status: 200, data: perfil },
      'GET /products': { status: 200, data: [] },
    })
    render(<App />)

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Estoque' }))

    // Assert
    expect(
      await screen.findByText('Saldo dos produtos nesta loja, com entradas e ajustes.'),
    ).toBeInTheDocument()
  })

  it('trocar de loja fecha o formulário de produto, que traz o estoque mínimo da loja anterior', async () => {
    // Arrange
    simularApi({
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
      'GET /products': { status: 200, data: [] },
      'GET /categories': { status: 200, data: [] },
    })
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Produtos' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Cadastrar produto' }))
    await screen.findByRole('heading', { name: 'Novo produto' })

    // Act
    await userEvent.selectOptions(screen.getByLabelText('Loja'), 'Loja Norte')

    // Assert
    await vi.waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Novo produto' })).not.toBeInTheDocument(),
    )
  })
})

describe('App, senha provisória', () => {
  beforeEach(() => {
    definirTokenDeAcesso('token')
  })

  it('CA-12 · com a senha provisória, abre a troca de senha em vez do sistema', async () => {
    // Arrange
    simularApi({
      'GET /auth/me': {
        status: 403,
        data: { statusCode: 403, message: 'Troque a senha provisória para continuar' },
      },
    })

    // Act
    render(<App />)

    // Assert
    expect(
      await screen.findByRole('heading', { name: 'Troque a senha provisória' }),
    ).toBeInTheDocument()
  })
})

describe('App, nova loja', () => {
  beforeEach(() => {
    definirTokenDeAcesso('token')
  })

  it('CA-15 · a loja criada aparece na seleção de lojas', async () => {
    // Arrange
    const comNova = { ...perfil, stores: [...perfil.stores, { id: 's9', name: 'Loja Nova' }] }
    let perfis = 0
    simularApi({
      'GET /auth/me': () => ({ status: 200, data: perfis++ === 0 ? perfil : comNova }),
      'GET /stores/s1': {
        status: 200,
        data: { id: 's1', name: 'Loja Centro', cnpj: null, address: null, phone: null },
      },
      'GET /stores/s1/settings': {
        status: 200,
        data: {
          requireOpenCashSession: true,
          allowNegativeStock: false,
          operatorMaxDiscountPercent: 10,
          timezone: 'America/Sao_Paulo',
        },
      },
      'POST /stores': {
        status: 201,
        data: { id: 's9', name: 'Loja Nova', cnpj: null, address: null, phone: null },
      },
    })
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Configurações' }))
    await userEvent.type(await screen.findByLabelText('Nome da nova loja'), 'Loja Nova')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Criar loja' }))

    // Assert
    expect(await screen.findByRole('option', { name: 'Loja Nova' })).toBeInTheDocument()
  })
})

describe('App, tela estreita', () => {
  const matchMediaOriginal = window.matchMedia

  beforeEach(() => {
    definirTokenDeAcesso('token')
    window.matchMedia = (consulta: string) =>
      ({ ...matchMediaOriginal(consulta), matches: true }) as MediaQueryList
    return () => {
      window.matchMedia = matchMediaOriginal
    }
  })

  it('ao escolher um módulo no celular, a gaveta do menu fecha', async () => {
    // Arrange
    simularApi({
      'GET /auth/me': { status: 200, data: perfil },
      'GET /users': { status: 200, data: [] },
    })
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Toggle Sidebar' }))

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Usuários' }))

    // Assert
    await vi.waitFor(() =>
      expect(screen.queryByRole('navigation', { name: 'Módulos' })).not.toBeInTheDocument(),
    )
  })

  it('com o menu fechado, a loja em que se está operando continua à vista', async () => {
    // Arrange
    simularApi({ 'GET /auth/me': { status: 200, data: perfil } })

    // Act
    render(<App />)

    // Assert
    expect(await screen.findByRole('banner')).toHaveTextContent('Loja Centro')
  })
})
