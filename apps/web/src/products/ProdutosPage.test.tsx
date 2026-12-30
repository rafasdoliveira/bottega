import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { simularApi } from '../test/http-falso'
import { renderizarComConsultas } from '../test/renderizar'
import type { Produto } from './api'
import { ProdutosPage } from './ProdutosPage'

const cafe: Produto = {
  id: 'p1',
  name: 'Café 500 g',
  sku: 'CAFE-500',
  barcode: null,
  unit: 'un',
  salePrice: 1890,
  salePriceFormatted: 'R$ 18,90',
  status: 'active',
  category: { id: 'c1', name: 'Mercearia' },
  currentStock: 5000,
  quantityFormatted: '5 un',
  minStock: 0,
  minStockFormatted: '0 un',
}

const mercearia = { id: 'c1', name: 'Mercearia' }

function erro(status: number, message: string) {
  return { status, data: { statusCode: status, message } }
}

async function preencherProduto(preco = '18,90') {
  await userEvent.type(await screen.findByLabelText('Nome'), 'Café 500 g')
  await userEvent.type(screen.getByLabelText('SKU'), 'abc-1')
  await userEvent.type(screen.getByLabelText('Preço de venda (R$)'), preco)
}

describe('ProdutosPage', () => {
  it('CA-8 · sem produtos, exibe "Nenhum produto cadastrado" e a ação "Cadastrar produto"', async () => {
    // Arrange
    simularApi({
      'GET /products': { status: 200, data: [] },
      'GET /categories': { status: 200, data: [] },
    })

    // Act
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="admin" />)

    // Assert
    expect(await screen.findByText('Nenhum produto cadastrado')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cadastrar produto' })).toBeInTheDocument()
  })

  it('CA-1 · a listagem exibe o produto com o preço e o saldo formatados pela API', async () => {
    // Arrange
    simularApi({
      'GET /products': { status: 200, data: [cafe] },
      'GET /categories': { status: 200, data: [mercearia] },
    })

    // Act
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="admin" />)

    // Assert
    const linha = (await screen.findByText('Café 500 g')).closest('tr')!
    expect(linha).toHaveTextContent('CAFE-500')
    expect(linha).toHaveTextContent('R$ 18,90')
    expect(linha).toHaveTextContent('5 un')
  })

  it('CA-1 · cadastrar envia o preço em centavos e mostra o produto na lista', async () => {
    // Arrange
    const api = simularApi({
      'GET /products': [
        { status: 200, data: [] },
        { status: 200, data: [cafe] },
      ],
      'GET /categories': { status: 200, data: [mercearia] },
      'POST /products': { status: 201, data: cafe },
    })
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="admin" />)
    await userEvent.click(await screen.findByRole('button', { name: 'Cadastrar produto' }))
    await preencherProduto()

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Salvar produto' }))

    // Assert
    expect(await screen.findByText('Café 500 g')).toBeInTheDocument()
    const envio = api.find((requisicao) => requisicao.method === 'post')!
    expect(JSON.parse(envio.data as string)).toEqual({
      name: 'Café 500 g',
      sku: 'abc-1',
      barcode: null,
      unit: 'un',
      salePrice: 1890,
      categoryId: null,
      minStock: 0,
    })
  })

  it('CA-2 · SKU repetido exibe "Já existe um produto com este SKU"', async () => {
    // Arrange
    simularApi({
      'GET /products': { status: 200, data: [] },
      'GET /categories': { status: 200, data: [] },
      'POST /products': erro(409, 'Já existe um produto com este SKU'),
    })
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="admin" />)
    await userEvent.click(await screen.findByRole('button', { name: 'Cadastrar produto' }))
    await preencherProduto()

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Salvar produto' }))

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('Já existe um produto com este SKU')
  })

  it('CA-3 · código de barras repetido exibe "Código de barras já cadastrado"', async () => {
    // Arrange
    simularApi({
      'GET /products': { status: 200, data: [] },
      'GET /categories': { status: 200, data: [] },
      'POST /products': erro(409, 'Código de barras já cadastrado'),
    })
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="admin" />)
    await userEvent.click(await screen.findByRole('button', { name: 'Cadastrar produto' }))
    await preencherProduto()
    await userEvent.type(screen.getByLabelText('Código de barras'), '7891000100103')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Salvar produto' }))

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('Código de barras já cadastrado')
  })

  it('CA-7 · preço negativo mostra a mensagem no campo e não envia o cadastro', async () => {
    // Arrange
    const api = simularApi({
      'GET /products': { status: 200, data: [] },
      'GET /categories': { status: 200, data: [] },
    })
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="admin" />)
    await userEvent.click(await screen.findByRole('button', { name: 'Cadastrar produto' }))
    await preencherProduto('-1')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Salvar produto' }))

    // Assert
    expect(await screen.findByLabelText('Preço de venda (R$)')).toHaveAccessibleDescription(
      'Informe um preço de venda igual ou maior que zero',
    )
    expect(api.some((requisicao) => requisicao.method === 'post')).toBe(false)
  })

  it('CA-7 · a mensagem de validação da API aparece no campo', async () => {
    // Arrange
    simularApi({
      'GET /products': { status: 200, data: [] },
      'GET /categories': { status: 200, data: [] },
      'POST /products': {
        status: 400,
        data: {
          statusCode: 400,
          message: 'Confira os campos destacados',
          fields: { salePrice: 'Informe um preço de venda igual ou maior que zero' },
        },
      },
    })
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="admin" />)
    await userEvent.click(await screen.findByRole('button', { name: 'Cadastrar produto' }))
    await preencherProduto()

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Salvar produto' }))

    // Assert
    expect(await screen.findByLabelText('Preço de venda (R$)')).toHaveAccessibleDescription(
      'Informe um preço de venda igual ou maior que zero',
    )
  })

  it('CA-5 · exclusão recusada mostra a mensagem da API e mantém a opção de inativar', async () => {
    // Arrange
    simularApi({
      'GET /products': { status: 200, data: [cafe] },
      'GET /categories': { status: 200, data: [] },
      'DELETE /products/p1': erro(422, 'Produto com vendas não pode ser excluído'),
    })
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="admin" />)
    await userEvent.click(await screen.findByRole('button', { name: 'Excluir Café 500 g' }))

    // Act
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Excluir' }),
    )

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Produto com vendas não pode ser excluído',
    )
    expect(screen.getByRole('button', { name: 'Inativar Café 500 g' })).toBeInTheDocument()
  })

  it('inativar envia o novo status do produto', async () => {
    // Arrange
    const api = simularApi({
      'GET /products': [
        { status: 200, data: [cafe] },
        { status: 200, data: [{ ...cafe, status: 'inactive' }] },
      ],
      'GET /categories': { status: 200, data: [] },
      'PATCH /products/p1': { status: 200, data: { ...cafe, status: 'inactive' } },
    })
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="admin" />)

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Inativar Café 500 g' }))

    // Assert
    expect(await screen.findByRole('button', { name: 'Reativar Café 500 g' })).toBeInTheDocument()
    const envio = api.find((requisicao) => requisicao.method === 'patch')!
    expect(JSON.parse(envio.data as string)).toEqual({ status: 'inactive' })
  })

  it('editar envia o preço alterado em centavos', async () => {
    // Arrange
    const api = simularApi({
      'GET /products': { status: 200, data: [cafe] },
      'GET /categories': { status: 200, data: [mercearia] },
      'PATCH /products/p1': { status: 200, data: { ...cafe, salePrice: 2000 } },
    })
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="admin" />)
    await userEvent.click(await screen.findByRole('button', { name: 'Editar Café 500 g' }))
    const preco = await screen.findByLabelText('Preço de venda (R$)')
    await userEvent.clear(preco)
    await userEvent.type(preco, '20')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Salvar produto' }))

    // Assert
    await screen.findByText('Produto salvo')
    const envio = api.find((requisicao) => requisicao.method === 'patch')!
    expect(JSON.parse(envio.data as string)).toMatchObject({
      salePrice: 2000,
      categoryId: 'c1',
      sku: 'CAFE-500',
    })
  })

  it('troca de unidade recusada mostra a mensagem da API e mantém o formulário aberto', async () => {
    // Arrange
    const mensagem =
      'A unidade não pode mudar para un: há loja com saldo ou estoque mínimo fracionado deste produto'
    simularApi({
      'GET /products': { status: 200, data: [{ ...cafe, unit: 'kg' }] },
      'GET /categories': { status: 200, data: [mercearia] },
      'PATCH /products/p1': erro(422, mensagem),
    })
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="admin" />)
    await userEvent.click(await screen.findByRole('button', { name: 'Editar Café 500 g' }))
    await userEvent.selectOptions(await screen.findByLabelText('Unidade'), 'un')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Salvar produto' }))

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(mensagem)
    expect(screen.getByLabelText('Unidade')).toHaveValue('un')
  })

  it('a busca envia o termo digitado para a API', async () => {
    // Arrange
    const api = simularApi({
      'GET /products': { status: 200, data: [cafe] },
      'GET /categories': { status: 200, data: [] },
    })
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="admin" />)

    // Act
    await userEvent.type(await screen.findByLabelText('Buscar produto'), 'acucar')

    // Assert
    await vi.waitFor(() =>
      expect(api.some((requisicao) => requisicao.params?.search === 'acucar')).toBe(true),
    )
  })

  it('o operador pede à API só os produtos ativos', async () => {
    // Arrange
    const api = simularApi({ 'GET /products': { status: 200, data: [cafe] } })

    // Act
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="operator" />)

    // Assert
    await screen.findByText('Café 500 g')
    expect(api.find((requisicao) => requisicao.url === '/products')?.params).toEqual({
      status: 'active',
    })
  })

  it('o operador consulta a lista sem as ações de cadastro', async () => {
    // Arrange
    simularApi({ 'GET /products': { status: 200, data: [cafe] } })

    // Act
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="operator" />)

    // Assert
    expect(await screen.findByText('Café 500 g')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cadastrar|Editar|Excluir|Inativar/ })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Categorias' })).toBeNull()
  })
})

describe('ProdutosPage, categorias', () => {
  it('CA-10 · nome de categoria repetido exibe "Já existe uma categoria com este nome"', async () => {
    // Arrange
    simularApi({
      'GET /products': { status: 200, data: [] },
      'GET /categories': { status: 200, data: [{ id: 'c2', name: 'Bebidas' }] },
      'POST /categories': erro(409, 'Já existe uma categoria com este nome'),
    })
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="admin" />)
    await userEvent.type(await screen.findByLabelText('Nome da categoria'), 'bebidas')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar categoria' }))

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Já existe uma categoria com este nome',
    )
  })

  it('renomear envia o novo nome da categoria', async () => {
    // Arrange
    const api = simularApi({
      'GET /products': { status: 200, data: [] },
      'GET /categories': { status: 200, data: [{ id: 'c2', name: 'Bebidas' }] },
      'PATCH /categories/c2': { status: 200, data: { id: 'c2', name: 'Bebidas e sucos' } },
    })
    renderizarComConsultas(<ProdutosPage storeId="s1" papel="admin" />)
    await userEvent.click(await screen.findByRole('button', { name: 'Renomear Bebidas' }))
    await userEvent.type(screen.getByLabelText('Nome da categoria'), ' e sucos')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Salvar categoria' }))

    // Assert
    await vi.waitFor(() => {
      const envio = api.find((requisicao) => requisicao.method === 'patch')
      expect(JSON.parse(envio!.data as string)).toEqual({ name: 'Bebidas e sucos' })
    })
  })
})
