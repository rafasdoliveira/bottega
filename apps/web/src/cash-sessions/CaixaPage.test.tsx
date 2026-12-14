import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { simularApi } from '../test/http-falso'
import { renderizarComConsultas } from '../test/renderizar'
import type { SessaoDeCaixa } from './api'
import { CaixaPage } from './CaixaPage'

const aberta: SessaoDeCaixa = {
  id: 'c1',
  storeId: 's1',
  status: 'open',
  user: { id: 'u1', name: 'Pessoa Fictícia' },
  openingAmount: 10000,
  openingAmountFormatted: 'R$ 100,00',
  countedAmount: null,
  countedAmountFormatted: null,
  expectedAmount: null,
  expectedAmountFormatted: null,
  difference: null,
  differenceFormatted: null,
  openedAt: '2026-12-14T11:00:00.000Z',
  openedAtFormatted: '14/12 às 08:00',
  openedOnAnotherDay: false,
  closedAt: null,
  closedAtFormatted: null,
  closedBy: null,
}

const fechada: SessaoDeCaixa = {
  ...aberta,
  status: 'closed',
  countedAmount: 14500,
  countedAmountFormatted: 'R$ 145,00',
  expectedAmount: 15000,
  expectedAmountFormatted: 'R$ 150,00',
  difference: -500,
  differenceFormatted: '-R$ 5,00',
  closedAt: '2026-12-14T21:00:00.000Z',
  closedAtFormatted: '14/12 às 18:00',
  closedBy: { id: 'u1', name: 'Pessoa Fictícia' },
}

const resumo = {
  cashSessionId: 'c1',
  status: 'open',
  openingAmount: 10000,
  openingAmountFormatted: 'R$ 100,00',
  cashSales: 8000,
  cashSalesFormatted: 'R$ 80,00',
  pixSales: 0,
  pixSalesFormatted: 'R$ 0,00',
  creditCardSales: 0,
  creditCardSalesFormatted: 'R$ 0,00',
  debitCardSales: 0,
  debitCardSalesFormatted: 'R$ 0,00',
  manualEntries: 2000,
  manualEntriesFormatted: 'R$ 20,00',
  manualWithdrawals: 5000,
  manualWithdrawalsFormatted: 'R$ 50,00',
  cashRefunds: 0,
  cashRefundsFormatted: 'R$ 0,00',
  expectedCash: 15000,
  expectedCashFormatted: 'R$ 150,00',
}

const semCaixa = { status: 404, data: { statusCode: 404, message: 'Nenhum caixa aberto' } }

function erro(status: number, message: string) {
  return { status, data: { statusCode: status, message } }
}

async function registrarMovimentacao(tipo: 'Entrada' | 'Saída', valor: string) {
  await userEvent.selectOptions(await screen.findByLabelText('Tipo'), tipo)
  await userEvent.type(screen.getByLabelText('Valor (R$)'), valor)
  await userEvent.type(screen.getByLabelText('Descrição'), 'Depósito no banco')
  await userEvent.click(screen.getByRole('button', { name: 'Registrar movimentação' }))
}

describe('CaixaPage', () => {
  it('CA-8 · sem caixa aberto, exibe "Nenhum caixa aberto" e a ação "Abrir caixa"', async () => {
    // Arrange
    simularApi({
      'GET /cash-sessions/current': semCaixa,
      'GET /cash-sessions': { status: 200, data: [] },
    })

    // Act
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)

    // Assert
    expect(await screen.findByText('Nenhum caixa aberto')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Abrir caixa' })).toBeInTheDocument()
  })

  it('abrir o caixa envia o valor inicial em centavos', async () => {
    // Arrange
    const api = simularApi({
      'GET /cash-sessions/current': [semCaixa, { status: 200, data: aberta }],
      'GET /cash-sessions': { status: 200, data: [] },
      'POST /cash-sessions': { status: 201, data: aberta },
    })
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)
    await userEvent.type(await screen.findByLabelText('Valor inicial (R$)'), '100,00')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Abrir caixa' }))

    // Assert
    expect(await screen.findByRole('button', { name: 'Fechar caixa' })).toBeInTheDocument()
    const envio = api.find((requisicao) => requisicao.method === 'post')!
    expect(JSON.parse(envio.data as string)).toEqual({ openingAmount: 10000 })
  })

  it('CA-2 · com caixa já aberto, exibe "Você já possui um caixa aberto"', async () => {
    // Arrange
    simularApi({
      'GET /cash-sessions/current': semCaixa,
      'GET /cash-sessions': { status: 200, data: [] },
      'POST /cash-sessions': erro(409, 'Você já possui um caixa aberto'),
    })
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)
    await userEvent.type(await screen.findByLabelText('Valor inicial (R$)'), '100')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Abrir caixa' }))

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('Você já possui um caixa aberto')
  })

  it('CA-13 · caixa aberto em outro dia exibe o aviso com a data e a ação "Fechar caixa"', async () => {
    // Arrange
    simularApi({
      'GET /cash-sessions/current': {
        status: 200,
        data: { ...aberta, openedAtFormatted: '02/12 às 08:00', openedOnAnotherDay: true },
      },
      'GET /cash-sessions': { status: 200, data: [] },
    })

    // Act
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)

    // Assert
    expect(
      await screen.findByText('Você tem um caixa aberto desde 02/12 às 08:00'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fechar caixa' })).toBeInTheDocument()
  })

  it('a movimentação envia o valor em centavos com uma chave de idempotência', async () => {
    // Arrange
    const api = simularApi({
      'GET /cash-sessions/current': { status: 200, data: aberta },
      'GET /cash-sessions': { status: 200, data: [] },
      'POST /cash-sessions/c1/movements': { status: 201, data: { id: 'm1' } },
    })
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)

    // Act
    await registrarMovimentacao('Saída', '50,00')

    // Assert
    expect(await screen.findByText('Movimentação registrada')).toBeInTheDocument()
    const envio = api.find((requisicao) => requisicao.method === 'post')!
    expect(JSON.parse(envio.data as string)).toEqual({
      type: 'withdrawal',
      amount: 5000,
      description: 'Depósito no banco',
    })
    expect(envio.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('depois de uma falha do servidor, a nova tentativa reenvia a mesma chave', async () => {
    // Arrange
    const api = simularApi({
      'GET /cash-sessions/current': { status: 200, data: aberta },
      'GET /cash-sessions': { status: 200, data: [] },
      'POST /cash-sessions/c1/movements': [
        erro(500, 'Erro inesperado. Tente novamente.'),
        { status: 201, data: { id: 'm1' } },
      ],
    })
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)
    await registrarMovimentacao('Entrada', '10')
    await screen.findByText('Erro inesperado. Tente novamente.')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Registrar movimentação' }))

    // Assert
    await screen.findByText('Movimentação registrada')
    const [primeira, segunda] = api.filter((requisicao) => requisicao.method === 'post')
    expect(segunda!.headers['Idempotency-Key']).toBe(primeira!.headers['Idempotency-Key'])
  })

  it('depois de uma recusa da API, a movimentação seguinte usa uma chave nova', async () => {
    // Arrange
    const api = simularApi({
      'GET /cash-sessions/current': { status: 200, data: aberta },
      'GET /cash-sessions': { status: 200, data: [] },
      'POST /cash-sessions/c1/movements': [
        erro(422, 'Valor maior que o dinheiro disponível no caixa'),
        { status: 201, data: { id: 'm1' } },
      ],
    })
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)
    await registrarMovimentacao('Saída', '200')
    await screen.findByRole('alert')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Registrar movimentação' }))

    // Assert
    await screen.findByText('Movimentação registrada')
    const [primeira, segunda] = api.filter((requisicao) => requisicao.method === 'post')
    expect(segunda!.headers['Idempotency-Key']).not.toBe(primeira!.headers['Idempotency-Key'])
  })

  it('o caixa aberto em outra aba aparece depois da recusa da abertura', async () => {
    // Arrange
    simularApi({
      'GET /cash-sessions/current': [semCaixa, { status: 200, data: aberta }],
      'GET /cash-sessions': { status: 200, data: [] },
      'POST /cash-sessions': erro(409, 'Você já possui um caixa aberto'),
    })
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)
    await userEvent.type(await screen.findByLabelText('Valor inicial (R$)'), '100')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Abrir caixa' }))

    // Assert
    expect(await screen.findByRole('button', { name: 'Fechar caixa' })).toBeInTheDocument()
  })

  it('o caixa fechado por outra pessoa sai da tela depois da recusa do fechamento', async () => {
    // Arrange
    simularApi({
      'GET /cash-sessions/current': [{ status: 200, data: aberta }, semCaixa],
      'GET /cash-sessions': { status: 200, data: [] },
      'GET /cash-sessions/c1/summary': { status: 200, data: resumo },
      'POST /cash-sessions/c1/close': erro(409, 'Este caixa já está fechado'),
    })
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)
    await userEvent.click(await screen.findByRole('button', { name: 'Fechar caixa' }))
    const quadro = await screen.findByRole('region', { name: 'Fechamento do caixa' })
    await userEvent.type(within(quadro).getByLabelText('Valor contado em dinheiro (R$)'), '150')

    // Act
    await userEvent.click(within(quadro).getByRole('button', { name: 'Confirmar fechamento' }))

    // Assert
    expect(await screen.findByText('Nenhum caixa aberto')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Este caixa já está fechado')
  })

  it('CA-7 · movimentar um caixa fechado exibe "Este caixa está fechado"', async () => {
    // Arrange
    simularApi({
      'GET /cash-sessions/current': { status: 200, data: aberta },
      'GET /cash-sessions': { status: 200, data: [] },
      'POST /cash-sessions/c1/movements': erro(422, 'Este caixa está fechado'),
    })
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)

    // Act
    await registrarMovimentacao('Entrada', '10')

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('Este caixa está fechado')
  })

  it('CA-12 · chave já usada com outros dados exibe "Esta operação já foi registrada com outros dados"', async () => {
    // Arrange
    simularApi({
      'GET /cash-sessions/current': { status: 200, data: aberta },
      'GET /cash-sessions': { status: 200, data: [] },
      'POST /cash-sessions/c1/movements': erro(
        422,
        'Esta operação já foi registrada com outros dados',
      ),
    })
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)

    // Act
    await registrarMovimentacao('Entrada', '10')

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Esta operação já foi registrada com outros dados',
    )
  })

  it('CA-14 · saída maior que o dinheiro do caixa exibe "Valor maior que o dinheiro disponível no caixa"', async () => {
    // Arrange
    simularApi({
      'GET /cash-sessions/current': { status: 200, data: aberta },
      'GET /cash-sessions': { status: 200, data: [] },
      'POST /cash-sessions/c1/movements': erro(
        422,
        'Valor maior que o dinheiro disponível no caixa',
      ),
    })
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)

    // Act
    await registrarMovimentacao('Saída', '200')

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Valor maior que o dinheiro disponível no caixa',
    )
  })

  it('valor zero mostra a mensagem no campo e não envia', async () => {
    // Arrange
    const api = simularApi({
      'GET /cash-sessions/current': { status: 200, data: aberta },
      'GET /cash-sessions': { status: 200, data: [] },
    })
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)

    // Act
    await registrarMovimentacao('Entrada', '0')

    // Assert
    expect(await screen.findByLabelText('Valor (R$)')).toHaveAccessibleDescription(
      'Informe um valor maior que zero',
    )
    expect(api.some((requisicao) => requisicao.method === 'post')).toBe(false)
  })

  it('CA-5 · abrir o fechamento mostra o resumo com o valor esperado em dinheiro', async () => {
    // Arrange
    simularApi({
      'GET /cash-sessions/current': { status: 200, data: aberta },
      'GET /cash-sessions': { status: 200, data: [] },
      'GET /cash-sessions/c1/summary': { status: 200, data: resumo },
    })
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Fechar caixa' }))

    // Assert
    const quadro = await screen.findByRole('region', { name: 'Fechamento do caixa' })
    expect(within(quadro).getByText('Dinheiro esperado').closest('div')).toHaveTextContent(
      'R$ 150,00',
    )
    expect(within(quadro).getByText('Vendas em dinheiro').closest('div')).toHaveTextContent(
      'R$ 80,00',
    )
    expect(within(quadro).getByText('Saídas').closest('div')).toHaveTextContent('R$ 50,00')
  })

  it('o fechamento envia o valor contado e exibe a diferença', async () => {
    // Arrange
    const api = simularApi({
      'GET /cash-sessions/current': [{ status: 200, data: aberta }, semCaixa],
      'GET /cash-sessions': { status: 200, data: [] },
      'GET /cash-sessions/c1/summary': { status: 200, data: resumo },
      'POST /cash-sessions/c1/close': { status: 200, data: fechada },
    })
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)
    await userEvent.click(await screen.findByRole('button', { name: 'Fechar caixa' }))
    const quadro = await screen.findByRole('region', { name: 'Fechamento do caixa' })
    await userEvent.type(within(quadro).getByLabelText('Valor contado em dinheiro (R$)'), '145')

    // Act
    await userEvent.click(within(quadro).getByRole('button', { name: 'Confirmar fechamento' }))

    // Assert
    expect(await screen.findByText('Caixa fechado. Diferença: -R$ 5,00')).toBeInTheDocument()
    const envio = api.find((requisicao) => requisicao.url === '/cash-sessions/c1/close')!
    expect(JSON.parse(envio.data as string)).toEqual({ countedAmount: 14500 })
  })

  it('o administrador fecha pelo histórico o caixa aberto de um operador', async () => {
    // Arrange
    const deOutro = { ...aberta, id: 'c2', user: { id: 'u2', name: 'Operador Fictício' } }
    const api = simularApi({
      'GET /cash-sessions/current': semCaixa,
      'GET /cash-sessions': { status: 200, data: [deOutro] },
      'GET /cash-sessions/c2/summary': {
        status: 200,
        data: { ...resumo, cashSessionId: 'c2' },
      },
      'POST /cash-sessions/c2/close': { status: 200, data: { ...fechada, id: 'c2' } },
    })
    renderizarComConsultas(<CaixaPage storeId="s1" papel="admin" />)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Fechar caixa de Operador Fictício' }),
    )
    const quadro = await screen.findByRole('region', { name: 'Fechamento do caixa' })
    await userEvent.type(within(quadro).getByLabelText('Valor contado em dinheiro (R$)'), '150')

    // Act
    await userEvent.click(within(quadro).getByRole('button', { name: 'Confirmar fechamento' }))

    // Assert
    await screen.findByText('Caixa fechado. Diferença: -R$ 5,00')
    expect(api.some((requisicao) => requisicao.url === '/cash-sessions/c2/close')).toBe(true)
  })

  it('o histórico mostra a sessão fechada com os valores e os horários', async () => {
    // Arrange
    simularApi({
      'GET /cash-sessions/current': semCaixa,
      'GET /cash-sessions': { status: 200, data: [fechada] },
    })

    // Act
    renderizarComConsultas(<CaixaPage storeId="s1" papel="operator" />)

    // Assert
    const linha = (await screen.findByText('-R$ 5,00')).closest('tr')!
    expect(linha).toHaveTextContent('14/12 às 08:00')
    expect(linha).toHaveTextContent('14/12 às 18:00')
    expect(linha).toHaveTextContent('R$ 150,00')
    expect(linha).toHaveTextContent('R$ 145,00')
  })
})
