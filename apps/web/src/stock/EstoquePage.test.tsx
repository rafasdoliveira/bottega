import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { Produto } from '../products/useProdutos'
import { simularApi } from '../test/http-falso'
import { renderizarComConsultas } from '../test/renderizar'
import type { Movimentacao } from './api'
import { EstoquePage } from './EstoquePage'

const cafe: Produto = {
  id: 'p1',
  name: 'Café 500 g',
  sku: 'CAFE-500',
  barcode: null,
  unit: 'un',
  salePrice: 1890,
  salePriceFormatted: 'R$ 18,90',
  status: 'active',
  category: null,
  currentStock: 5000,
  quantityFormatted: '5 un',
  minStock: 0,
  minStockFormatted: '0 un',
}

const entrada: Movimentacao = {
  id: 'm1',
  productId: 'p1',
  type: 'entry',
  quantity: 2000,
  quantityFormatted: '2 un',
  totalCost: 1000,
  totalCostFormatted: 'R$ 10,00',
  stockBefore: 3000,
  stockBeforeFormatted: '3 un',
  stockAfter: 5000,
  stockAfterFormatted: '5 un',
  averageCost: 50000,
  averageCostFormatted: 'R$ 5,00',
  reason: null,
  user: { id: 'u1', name: 'Pessoa Fictícia' },
  createdAt: '2026-12-14T13:00:00.000Z',
}

function erro(status: number, message: string) {
  return { status, data: { statusCode: status, message } }
}

async function abrirCafe() {
  renderizarComConsultas(<EstoquePage storeId="s1" />)
  await userEvent.click(await screen.findByRole('button', { name: 'Movimentar Café 500 g' }))
}

describe('EstoquePage', () => {
  it('CA-7 · sem movimentações, exibe "Nenhuma movimentação encontrada"', async () => {
    // Arrange
    simularApi({
      'GET /products': { status: 200, data: [cafe] },
      'GET /products/p1/stock-movements': { status: 200, data: [] },
    })

    // Act
    await abrirCafe()

    // Assert
    expect(await screen.findByText('Nenhuma movimentação encontrada')).toBeInTheDocument()
  })

  it('o histórico mostra cada movimentação com os textos da API', async () => {
    // Arrange
    simularApi({
      'GET /products': { status: 200, data: [cafe] },
      'GET /products/p1/stock-movements': { status: 200, data: [entrada] },
    })

    // Act
    await abrirCafe()

    // Assert
    const linha = (await screen.findByText('Entrada')).closest('tr')!
    expect(linha).toHaveTextContent('2 un')
    expect(linha).toHaveTextContent('R$ 10,00')
    expect(linha).toHaveTextContent('R$ 5,00')
    expect(linha).toHaveTextContent('Pessoa Fictícia')
  })

  it('a baixa de uma venda aparece no histórico como "Venda"', async () => {
    // Arrange
    const baixa: Movimentacao = {
      ...entrada,
      type: 'sale',
      quantity: -1000,
      quantityFormatted: '-1 un',
      totalCost: null,
      totalCostFormatted: null,
    }
    simularApi({
      'GET /products': { status: 200, data: [cafe] },
      'GET /products/p1/stock-movements': { status: 200, data: [baixa] },
    })

    // Act
    await abrirCafe()

    // Assert
    const linha = (await screen.findByText('Venda')).closest('tr')!
    expect(linha).toHaveTextContent('-1 un')
  })

  it('a entrada envia a quantidade em milésimos, o custo em centavos e uma chave de idempotência', async () => {
    // Arrange
    const api = simularApi({
      'GET /products': { status: 200, data: [cafe] },
      'GET /products/p1/stock-movements': { status: 200, data: [] },
      'POST /stock/entries': { status: 201, data: entrada },
    })
    await abrirCafe()
    await userEvent.type(screen.getByLabelText('Quantidade da entrada'), '2')
    await userEvent.type(screen.getByLabelText('Custo total (R$)'), '10,00')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }))

    // Assert
    expect(await screen.findByText('Entrada registrada')).toBeInTheDocument()
    const envio = api.find((requisicao) => requisicao.method === 'post')!
    expect(JSON.parse(envio.data as string)).toEqual({
      productId: 'p1',
      quantity: 2000,
      totalCost: 1000,
    })
    expect(envio.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('depois de uma falha, a nova tentativa reenvia a mesma chave de idempotência', async () => {
    // Arrange
    const api = simularApi({
      'GET /products': { status: 200, data: [cafe] },
      'GET /products/p1/stock-movements': { status: 200, data: [] },
      'POST /stock/entries': [
        erro(500, 'Erro inesperado. Tente novamente.'),
        { status: 201, data: entrada },
      ],
    })
    await abrirCafe()
    await userEvent.type(screen.getByLabelText('Quantidade da entrada'), '2')
    await userEvent.type(screen.getByLabelText('Custo total (R$)'), '10,00')
    await userEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }))
    await screen.findByText('Erro inesperado. Tente novamente.')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }))

    // Assert
    await screen.findByText('Entrada registrada')
    const [primeira, segunda] = api.filter((requisicao) => requisicao.method === 'post')
    expect(segunda!.headers['Idempotency-Key']).toBe(primeira!.headers['Idempotency-Key'])
  })

  it('depois de uma recusa da API, a operação seguinte usa uma chave nova', async () => {
    // Arrange
    const api = simularApi({
      'GET /products': { status: 200, data: [cafe] },
      'GET /products/p1/stock-movements': { status: 200, data: [] },
      'POST /stock/entries': [
        erro(422, 'Esta operação já foi registrada com outros dados'),
        { status: 201, data: entrada },
      ],
    })
    await abrirCafe()
    await userEvent.type(screen.getByLabelText('Quantidade da entrada'), '3')
    await userEvent.type(screen.getByLabelText('Custo total (R$)'), '10,00')
    await userEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }))
    await screen.findByRole('alert')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }))

    // Assert
    await screen.findByText('Entrada registrada')
    const [primeira, segunda] = api.filter((requisicao) => requisicao.method === 'post')
    expect(segunda!.headers['Idempotency-Key']).not.toBe(primeira!.headers['Idempotency-Key'])
  })

  it('o produto escolhido continua aberto quando a busca o tira da lista', async () => {
    // Arrange
    simularApi({
      'GET /products': (config) => ({
        status: 200,
        data: config.params?.search ? [] : [cafe],
      }),
      'GET /products/p1/stock-movements': { status: 200, data: [] },
    })
    await abrirCafe()
    await userEvent.type(screen.getByLabelText('Quantidade da entrada'), '2')

    // Act
    await userEvent.type(screen.getByLabelText('Buscar produto'), 'arroz')

    // Assert
    expect(await screen.findByText('Nenhum produto encontrado')).toBeInTheDocument()
    expect(screen.getByLabelText('Quantidade da entrada')).toHaveValue('2')
  })

  it('CA-15 · chave já usada com outros dados exibe "Esta operação já foi registrada com outros dados"', async () => {
    // Arrange
    simularApi({
      'GET /products': { status: 200, data: [cafe] },
      'GET /products/p1/stock-movements': { status: 200, data: [] },
      'POST /stock/entries': erro(422, 'Esta operação já foi registrada com outros dados'),
    })
    await abrirCafe()
    await userEvent.type(screen.getByLabelText('Quantidade da entrada'), '2')
    await userEvent.type(screen.getByLabelText('Custo total (R$)'), '10,00')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }))

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Esta operação já foi registrada com outros dados',
    )
  })

  it('o ajuste de saída envia a quantidade negativa e o motivo', async () => {
    // Arrange
    const api = simularApi({
      'GET /products': { status: 200, data: [cafe] },
      'GET /products/p1/stock-movements': { status: 200, data: [] },
      'POST /stock/adjustments': { status: 201, data: { ...entrada, type: 'adjustment' } },
    })
    await abrirCafe()
    await userEvent.selectOptions(screen.getByLabelText('Operação'), 'Tirar do saldo')
    await userEvent.type(screen.getByLabelText('Quantidade do ajuste'), '1')
    await userEvent.type(screen.getByLabelText('Motivo'), 'Avaria')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Registrar ajuste' }))

    // Assert
    expect(await screen.findByText('Ajuste registrado')).toBeInTheDocument()
    const envio = api.find((requisicao) => requisicao.method === 'post')!
    expect(JSON.parse(envio.data as string)).toEqual({
      productId: 'p1',
      quantity: -1000,
      reason: 'Avaria',
    })
  })

  it('CA-4 · ajuste além do saldo exibe "Estoque insuficiente"', async () => {
    // Arrange
    simularApi({
      'GET /products': { status: 200, data: [cafe] },
      'GET /products/p1/stock-movements': { status: 200, data: [] },
      'POST /stock/adjustments': erro(422, 'Estoque insuficiente'),
    })
    await abrirCafe()
    await userEvent.selectOptions(screen.getByLabelText('Operação'), 'Tirar do saldo')
    await userEvent.type(screen.getByLabelText('Quantidade do ajuste'), '6')
    await userEvent.type(screen.getByLabelText('Motivo'), 'Contagem')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Registrar ajuste' }))

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('Estoque insuficiente')
  })

  it('a mensagem de validação da API aparece no campo', async () => {
    // Arrange
    simularApi({
      'GET /products': { status: 200, data: [cafe] },
      'GET /products/p1/stock-movements': { status: 200, data: [] },
      'POST /stock/entries': {
        status: 400,
        data: {
          statusCode: 400,
          message: 'Confira os campos destacados',
          fields: { quantity: 'Informe uma quantidade inteira para produto vendido por unidade' },
        },
      },
    })
    await abrirCafe()
    await userEvent.type(screen.getByLabelText('Quantidade da entrada'), '1,5')
    await userEvent.type(screen.getByLabelText('Custo total (R$)'), '10')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Registrar entrada' }))

    // Assert
    expect(await screen.findByLabelText('Quantidade da entrada')).toHaveAccessibleDescription(
      'Informe uma quantidade inteira para produto vendido por unidade',
    )
  })
})
