import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { simularApi } from '../test/http-falso'
import { renderizarComConsultas } from '../test/renderizar'
import { ConfiguracaoDaLojaPage } from './ConfiguracaoDaLojaPage'

const configuracoes = {
  requireOpenCashSession: true,
  allowNegativeStock: false,
  operatorMaxDiscountPercent: 10,
  timezone: 'America/Sao_Paulo',
}

function loja(campos: Partial<Record<'name' | 'cnpj' | 'address' | 'phone', string | null>> = {}) {
  return { id: 's1', name: 'Loja Centro', cnpj: null, address: null, phone: null, ...campos }
}

describe('ConfiguracaoDaLojaPage', () => {
  it('CA-1 · ao reabrir, exibe o nome e o CNPJ salvos', async () => {
    // Arrange
    simularApi({
      'GET /stores/s1': { status: 200, data: loja({ name: 'Loja Sul', cnpj: '11222333000181' }) },
      'GET /stores/s1/settings': { status: 200, data: configuracoes },
    })

    // Act
    renderizarComConsultas(<ConfiguracaoDaLojaPage storeId="s1" />)

    // Assert
    expect(await screen.findByLabelText('Nome')).toHaveValue('Loja Sul')
    expect(screen.getByLabelText('CNPJ')).toHaveValue('11222333000181')
  })

  it('CA-7 · CNPJ recusado pela API fica marcado no campo', async () => {
    // Arrange
    simularApi({
      'GET /stores/s1': { status: 200, data: loja() },
      'GET /stores/s1/settings': { status: 200, data: configuracoes },
      'PATCH /stores/s1': {
        status: 400,
        data: {
          statusCode: 400,
          message: 'Confira os campos destacados',
          fields: { cnpj: 'CNPJ inválido' },
        },
      },
    })
    renderizarComConsultas(<ConfiguracaoDaLojaPage storeId="s1" />)
    await userEvent.type(await screen.findByLabelText('CNPJ'), '11222333000182')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Salvar dados da loja' }))

    // Assert
    expect(await screen.findByText('CNPJ inválido')).toBeInTheDocument()
  })

  it('CA-7 · desconto de 150% fica marcado no campo e não chama a API', async () => {
    // Arrange
    const recebidas = simularApi({
      'GET /stores/s1': { status: 200, data: loja() },
      'GET /stores/s1/settings': { status: 200, data: configuracoes },
    })
    renderizarComConsultas(<ConfiguracaoDaLojaPage storeId="s1" />)
    const desconto = await screen.findByLabelText('Desconto máximo do operador (%)')
    await userEvent.clear(desconto)
    await userEvent.type(desconto, '150')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Salvar configurações' }))

    // Assert
    expect(await screen.findByText('Informe um percentual inteiro de 0 a 100')).toBeInTheDocument()
    expect(recebidas.some((r) => r.method === 'patch')).toBe(false)
  })

  it('CA-8 · sem telefone nem endereço, os campos aparecem vazios', async () => {
    // Arrange
    simularApi({
      'GET /stores/s1': { status: 200, data: loja() },
      'GET /stores/s1/settings': { status: 200, data: configuracoes },
    })

    // Act
    renderizarComConsultas(<ConfiguracaoDaLojaPage storeId="s1" />)

    // Assert
    expect(await screen.findByLabelText('Endereço')).toHaveValue('')
    expect(screen.getByLabelText('Telefone')).toHaveValue('')
  })

  it('CA-8 · o telefone que faltava pode ser salvo depois', async () => {
    // Arrange
    const recebidas = simularApi({
      'GET /stores/s1': { status: 200, data: loja() },
      'GET /stores/s1/settings': { status: 200, data: configuracoes },
      'PATCH /stores/s1': { status: 200, data: loja({ phone: '(11) 4000-0000' }) },
    })
    renderizarComConsultas(<ConfiguracaoDaLojaPage storeId="s1" />)
    await userEvent.type(await screen.findByLabelText('Telefone'), '(11) 4000-0000')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Salvar dados da loja' }))

    // Assert
    expect(await screen.findByRole('status')).toHaveTextContent('Dados da loja salvos')
    const envio = recebidas.find((r) => r.method === 'patch')
    expect(JSON.parse(envio?.data as string)).toMatchObject({
      phone: '(11) 4000-0000',
      address: null,
    })
  })
})
