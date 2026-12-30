import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { criarApp, entrar } from '../test/app.js'
import {
  comoAdmin,
  criarCategoria,
  criarLoja,
  criarProduto,
  criarTenant,
  criarUsuario,
  definirEstoqueMinimo,
  definirSaldo,
  esperarTravaNoBanco,
} from '../test/cenario.js'

async function produtoGravado(id: string) {
  return comoAdmin(async (c) => {
    const { rows } = await c.query(
      'SELECT name, sku, sale_price, status FROM products WHERE id = $1',
      [id],
    )
    return rows[0]
  })
}

async function unidadeGravada(id: string) {
  return comoAdmin(async (c) => {
    const { rows } = await c.query<{ unit: string }>('SELECT unit FROM products WHERE id = $1', [
      id,
    ])
    return rows[0]!.unit
  })
}

async function quantosProdutos(tenantId: string) {
  return comoAdmin(async (c) => {
    const { rows } = await c.query<{ n: string }>(
      'SELECT count(*) AS n FROM products WHERE tenant_id = $1',
      [tenantId],
    )
    return Number(rows[0]!.n)
  })
}

const MENSAGEM_TROCA_RECUSADA =
  'A unidade não pode mudar para un: há loja com saldo ou estoque mínimo fracionado deste produto'

describe('produtos (SPEC-002)', () => {
  let app: INestApplication

  beforeAll(async () => {
    app = await criarApp()
  })

  afterAll(async () => {
    await app.close()
  })

  async function empresa() {
    const tenantId = await criarTenant()
    const loja = await criarLoja(tenantId, 'Loja A')
    const admin = (await entrar(app, (await criarUsuario({ tenantId, papel: 'admin' })).email))
      .accessToken
    const operador = (
      await entrar(app, (await criarUsuario({ tenantId, papel: 'operator', lojas: [loja] })).email)
    ).accessToken
    return { tenantId, loja, admin, operador }
  }

  function como(token: string, loja: string) {
    const servidor = app.getHttpServer()
    const comCabecalhos = (r: request.Test) =>
      r.set('Authorization', `Bearer ${token}`).set('X-Store-Id', loja)
    return {
      get: (url: string) => comCabecalhos(request(servidor).get(url)),
      post: (url: string) => comCabecalhos(request(servidor).post(url)),
      patch: (url: string) => comCabecalhos(request(servidor).patch(url)),
      delete: (url: string) => comCabecalhos(request(servidor).delete(url)),
    }
  }

  describe('POST /products', () => {
    it('CA-1 · administrador cadastra produto válido e recebe 201 com o produto ativo', async () => {
      // Arrange
      const { loja, admin } = await empresa()

      // Act
      const resposta = await como(admin, loja)
        .post('/products')
        .send({ name: 'Café 500 g', sku: 'CAFE-500', salePrice: 1890, unit: 'un' })

      // Assert
      expect(resposta.status).toBe(201)
      expect(resposta.body).toMatchObject({
        name: 'Café 500 g',
        sku: 'CAFE-500',
        salePrice: 1890,
        salePriceFormatted: 'R$ 18,90',
        unit: 'un',
        status: 'active',
        currentStock: 0,
        quantityFormatted: '0 un',
      })
    })

    it('CA-1 · o produto cadastrado aparece na listagem', async () => {
      // Arrange
      const { loja, admin } = await empresa()
      await como(admin, loja)
        .post('/products')
        .send({ name: 'Arroz 5 kg', sku: 'ARROZ-5', salePrice: 2990, unit: 'un' })

      // Act
      const resposta = await como(admin, loja).get('/products')

      // Assert
      expect(resposta.body.map((p: { name: string }) => p.name)).toEqual(['Arroz 5 kg'])
    })

    it('CA-2 · SKU repetido sem diferenciar maiúsculas responde 409 e nada é gravado', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      await criarProduto({ tenantId, sku: 'ABC-1' })

      // Act
      const resposta = await como(admin, loja)
        .post('/products')
        .send({ name: 'Outro', sku: 'abc-1', salePrice: 100, unit: 'un' })

      // Assert
      expect(resposta.status).toBe(409)
      expect(resposta.body.message).toBe('Já existe um produto com este SKU')
      expect(await quantosProdutos(tenantId)).toBe(1)
    })

    it('o mesmo SKU em outro tenant é aceito', async () => {
      // Arrange
      await criarProduto({ tenantId: await criarTenant('Vizinha'), sku: 'COMUM-1' })
      const { loja, admin } = await empresa()

      // Act
      const resposta = await como(admin, loja)
        .post('/products')
        .send({ name: 'Comum', sku: 'COMUM-1', salePrice: 100, unit: 'un' })

      // Assert
      expect(resposta.status).toBe(201)
    })

    it('CA-3 · código de barras já usado no tenant responde 409', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      await criarProduto({ tenantId, barcode: '7891000100103' })

      // Act
      const resposta = await como(admin, loja)
        .post('/products')
        .send({ name: 'Outro', barcode: '7891000100103', salePrice: 100, unit: 'un' })

      // Assert
      expect(resposta.status).toBe(409)
      expect(resposta.body.message).toBe('Código de barras já cadastrado')
    })

    it('CA-7 · preço de venda negativo responde 400 com o campo e nada é gravado', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()

      // Act
      const resposta = await como(admin, loja)
        .post('/products')
        .send({ name: 'Negativo', salePrice: -1, unit: 'un' })

      // Assert
      expect(resposta.status).toBe(400)
      expect(Object.keys(resposta.body.fields)).toEqual(['salePrice'])
      expect(await quantosProdutos(tenantId)).toBe(0)
    })

    it('CA-9 · operador recebe 403 ao cadastrar e nada é gravado', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()

      // Act
      const resposta = await como(operador, loja)
        .post('/products')
        .send({ name: 'Proibido', salePrice: 100, unit: 'un' })

      // Assert
      expect(resposta.status).toBe(403)
      expect(await quantosProdutos(tenantId)).toBe(0)
    })

    it('CA-11 · sem SKU, a API gera o próximo da sequência do tenant', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      await comoAdmin((c) =>
        c.query('INSERT INTO product_sku_sequences (tenant_id, last_value) VALUES ($1, 41)', [
          tenantId,
        ]),
      )

      // Act
      const resposta = await como(admin, loja)
        .post('/products')
        .send({ name: 'Sem SKU', salePrice: 100, unit: 'un' })

      // Assert
      expect(resposta.status).toBe(201)
      expect(resposta.body.sku).toBe('P00042')
    })

    it('o primeiro SKU gerado do tenant é P00001', async () => {
      // Arrange
      const { loja, admin } = await empresa()

      // Act
      const resposta = await como(admin, loja)
        .post('/products')
        .send({ name: 'Primeiro', sku: '', salePrice: 100, unit: 'un' })

      // Assert
      expect(resposta.body.sku).toBe('P00001')
    })

    it('o SKU gerado pula um código já digitado à mão', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      await criarProduto({ tenantId, sku: 'p00001' })

      // Act
      const resposta = await como(admin, loja)
        .post('/products')
        .send({ name: 'Pula', salePrice: 100, unit: 'un' })

      // Assert
      expect(resposta.body.sku).toBe('P00002')
    })

    it('estoque mínimo fracionado para produto por unidade responde 400', async () => {
      // Arrange
      const { loja, admin } = await empresa()

      // Act
      const resposta = await como(admin, loja)
        .post('/products')
        .send({ name: 'Fração', salePrice: 100, unit: 'un', minStock: 1500 })

      // Assert
      expect(resposta.status).toBe(400)
      expect(Object.keys(resposta.body.fields)).toEqual(['minStock'])
    })

    it('categoria de outro tenant responde 400 no campo categoryId', async () => {
      // Arrange
      const alheia = await criarCategoria(await criarTenant('Vizinha'), 'Alheia')
      const { loja, admin } = await empresa()

      // Act
      const resposta = await como(admin, loja)
        .post('/products')
        .send({ name: 'Intruso', salePrice: 100, unit: 'un', categoryId: alheia })

      // Assert
      expect(resposta.status).toBe(400)
      expect(Object.keys(resposta.body.fields)).toEqual(['categoryId'])
    })
  })

  describe('GET /products', () => {
    it('CA-4 · busca sem acento e sem maiúsculas encontra só produtos do tenant da sessão', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      await criarProduto({ tenantId, nome: 'Açúcar Refinado 1 kg' })
      await criarProduto({ tenantId, nome: 'Sal Grosso' })
      await criarProduto({ tenantId: await criarTenant('Vizinha'), nome: 'Açúcar Cristal' })

      // Act
      const resposta = await como(admin, loja).get('/products?search=ACUCAR')

      // Assert
      expect(resposta.body.map((p: { name: string }) => p.name)).toEqual(['Açúcar Refinado 1 kg'])
    })

    it('CA-4 · busca sem acento encontra o nome gravado em maiúsculas acentuadas', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      await criarProduto({ tenantId, nome: 'AÇÚCAR CRISTAL' })

      // Act
      const resposta = await como(admin, loja).get('/products?search=acucar')

      // Assert
      expect(resposta.body.map((p: { name: string }) => p.name)).toEqual(['AÇÚCAR CRISTAL'])
    })

    it('filtros vazios na URL valem como ausentes', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      await criarProduto({ tenantId, nome: 'Arroz' })

      // Act
      const resposta = await como(admin, loja).get('/products?search=&status=&categoryId=')

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body.map((p: { name: string }) => p.name)).toEqual(['Arroz'])
    })

    it('CA-4 · busca encontra pelo SKU igual ao termo, sem diferenciar maiúsculas', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      await criarProduto({ tenantId, nome: 'Feijão', sku: 'FEIJ-01' })
      await criarProduto({ tenantId, nome: 'Feijão Preto', sku: 'FEIJ-012' })

      // Act
      const resposta = await como(admin, loja).get('/products?search=feij-01')

      // Assert
      expect(resposta.body.map((p: { sku: string }) => p.sku)).toEqual(['FEIJ-01'])
    })

    it('CA-4 · busca encontra pelo código de barras igual ao termo', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      await criarProduto({ tenantId, nome: 'Leite', barcode: '7891000055123' })
      await criarProduto({ tenantId, nome: 'Outro Leite', barcode: '78910000551' })

      // Act
      const resposta = await como(admin, loja).get('/products?search=7891000055123')

      // Assert
      expect(resposta.body.map((p: { name: string }) => p.name)).toEqual(['Leite'])
    })

    it('busca com % e _ procura os caracteres, não curingas', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      await criarProduto({ tenantId, nome: 'Desconto 10% off' })
      await criarProduto({ tenantId, nome: 'Qualquer Coisa' })

      // Act
      const resposta = await como(admin, loja).get(`/products?search=${encodeURIComponent('%')}`)

      // Assert
      expect(resposta.body.map((p: { name: string }) => p.name)).toEqual(['Desconto 10% off'])
    })

    it('CA-6 · produto inativo não aparece com status=active', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      await criarProduto({ tenantId, nome: 'Ativo' })
      await criarProduto({ tenantId, nome: 'Inativo', status: 'inactive' })

      // Act
      const resposta = await como(admin, loja).get('/products?status=active')

      // Assert
      expect(resposta.body.map((p: { name: string }) => p.name)).toEqual(['Ativo'])
    })

    it('filtra pela categoria', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const bebidas = await criarCategoria(tenantId, 'Bebidas')
      await criarProduto({ tenantId, nome: 'Suco', categoriaId: bebidas })
      await criarProduto({ tenantId, nome: 'Pão' })

      // Act
      const resposta = await como(admin, loja).get(`/products?categoryId=${bebidas}`)

      // Assert
      expect(resposta.body).toMatchObject([
        { name: 'Suco', category: { id: bebidas, name: 'Bebidas' } },
      ])
    })

    it('CA-12 · traz o saldo da loja selecionada, sem o de outra loja', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const lojaB = await criarLoja(tenantId, 'Loja B')
      const produto = await criarProduto({ tenantId, nome: 'Biscoito', unidade: 'un' })
      await definirSaldo(tenantId, loja, produto, 5000)
      await definirSaldo(tenantId, lojaB, produto, 3000)

      // Act
      const resposta = await como(admin, loja).get('/products')

      // Assert
      expect(resposta.body).toEqual([
        expect.objectContaining({ currentStock: 5000, quantityFormatted: '5 un' }),
      ])
    })

    it('operador consulta a listagem', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      await criarProduto({ tenantId, nome: 'Visível' })

      // Act
      const resposta = await como(operador, loja).get('/products')

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body).toHaveLength(1)
    })

    it('sem X-Store-Id responde 400', async () => {
      // Arrange
      const { admin } = await empresa()

      // Act
      const resposta = await request(app.getHttpServer())
        .get('/products')
        .set('Authorization', `Bearer ${admin}`)

      // Assert
      expect(resposta.status).toBe(400)
    })
  })

  describe('GET /products/:id', () => {
    it('produto de outro tenant responde 404', async () => {
      // Arrange
      const alheio = await criarProduto({ tenantId: await criarTenant('Vizinha') })
      const { loja, admin } = await empresa()

      // Act
      const resposta = await como(admin, loja).get(`/products/${alheio}`)

      // Assert
      expect(resposta.status).toBe(404)
      expect(resposta.body.message).toBe('Produto não encontrado')
    })
  })

  describe('PATCH /products/:id', () => {
    it('administrador inativa o produto', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })

      // Act
      const resposta = await como(admin, loja)
        .patch(`/products/${produto}`)
        .send({ status: 'inactive' })

      // Assert
      expect(resposta.body.status).toBe('inactive')
      expect((await produtoGravado(produto)).status).toBe('inactive')
    })

    it('administrador define o estoque mínimo só da loja selecionada', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      await criarLoja(tenantId, 'Loja B')
      const produto = await criarProduto({ tenantId, unidade: 'kg' })

      // Act
      const resposta = await como(admin, loja)
        .patch(`/products/${produto}`)
        .send({ minStock: 2500 })

      // Assert
      expect(resposta.body).toMatchObject({ minStock: 2500, minStockFormatted: '2,500 kg' })
      const minimos = await comoAdmin((c) =>
        c.query('SELECT store_id, min_stock FROM product_stocks WHERE product_id = $1', [produto]),
      )
      expect(minimos.rows).toEqual([{ store_id: loja, min_stock: '2500' }])
    })

    it('trocar para un com saldo fracionado em outra loja responde 422 e mantém a unidade', async () => {
      // Arrange
      const { tenantId, loja: lojaA, admin } = await empresa()
      const lojaB = await criarLoja(tenantId, 'Loja B')
      const produto = await criarProduto({ tenantId, unidade: 'kg' })
      await definirSaldo(tenantId, lojaA, produto, 1500)

      // Act
      const resposta = await como(admin, lojaB).patch(`/products/${produto}`).send({ unit: 'un' })

      // Assert
      expect(resposta.status).toBe(422)
      expect(resposta.body.message).toBe(MENSAGEM_TROCA_RECUSADA)
      expect(await unidadeGravada(produto)).toBe('kg')
    })

    it('trocar para un com saldo negativo fracionado responde 422 e mantém a unidade', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId, unidade: 'kg' })
      await definirSaldo(tenantId, loja, produto, -500)

      // Act
      const resposta = await como(admin, loja).patch(`/products/${produto}`).send({ unit: 'un' })

      // Assert
      expect(resposta.status).toBe(422)
      expect(await unidadeGravada(produto)).toBe('kg')
    })

    it('trocar para un com estoque mínimo fracionado em outra loja responde 422 e nada é gravado', async () => {
      // Arrange
      const { tenantId, loja: lojaA, admin } = await empresa()
      const lojaB = await criarLoja(tenantId, 'Loja B')
      const produto = await criarProduto({ tenantId, nome: 'Original', unidade: 'kg' })
      await definirEstoqueMinimo(tenantId, lojaA, produto, 2500)

      // Act
      const resposta = await como(admin, lojaB)
        .patch(`/products/${produto}`)
        .send({ name: 'Alterado', unit: 'un', minStock: 1000 })

      // Assert
      expect(resposta.status).toBe(422)
      expect(resposta.body.message).toBe(MENSAGEM_TROCA_RECUSADA)
      expect(await unidadeGravada(produto)).toBe('kg')
      expect((await produtoGravado(produto)).name).toBe('Original')
      const minimos = await comoAdmin((c) =>
        c.query('SELECT store_id, min_stock FROM product_stocks WHERE product_id = $1', [produto]),
      )
      expect(minimos.rows).toEqual([{ store_id: lojaA, min_stock: '2500' }])
    })

    it('trocar para un com estoque mínimo fracionado na loja selecionada responde 422', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId, unidade: 'kg' })
      await definirEstoqueMinimo(tenantId, loja, produto, 2500)

      // Act
      const resposta = await como(admin, loja).patch(`/products/${produto}`).send({ unit: 'un' })

      // Assert
      expect(resposta.status).toBe(422)
      expect(await unidadeGravada(produto)).toBe('kg')
    })

    it('trocar para un corrigindo o mínimo da loja selecionada na mesma edição é aceito', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId, unidade: 'kg' })
      await definirEstoqueMinimo(tenantId, loja, produto, 2500)

      // Act
      const resposta = await como(admin, loja)
        .patch(`/products/${produto}`)
        .send({ unit: 'un', minStock: 3000 })

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body).toMatchObject({ unit: 'un', minStock: 3000 })
    })

    it('trocar para un com saldos e mínimos inteiros em todas as lojas é aceito', async () => {
      // Arrange
      const { tenantId, loja: lojaA, admin } = await empresa()
      const lojaB = await criarLoja(tenantId, 'Loja B')
      const produto = await criarProduto({ tenantId, unidade: 'kg' })
      await definirSaldo(tenantId, lojaA, produto, 2000)
      await definirEstoqueMinimo(tenantId, lojaB, produto, 5000)

      // Act
      const resposta = await como(admin, lojaA).patch(`/products/${produto}`).send({ unit: 'un' })

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body).toMatchObject({ unit: 'un', quantityFormatted: '2 un' })
    })

    it('trocar para uma unidade que aceita fração não confere os saldos', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId, unidade: 'kg' })
      await definirSaldo(tenantId, loja, produto, 1500)

      // Act
      const resposta = await como(admin, loja).patch(`/products/${produto}`).send({ unit: 'L' })

      // Assert
      expect(resposta.status).toBe(200)
      expect(await unidadeGravada(produto)).toBe('L')
    })

    it('a troca para un espera a entrada fracionada em andamento e é recusada', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId, unidade: 'kg' })

      // Act
      const resposta = await comoAdmin(async (entrada) => {
        await entrada.query('BEGIN')
        await entrada.query('SELECT unit FROM products WHERE id = $1 FOR SHARE', [produto])
        await entrada.query(
          `INSERT INTO product_stocks (tenant_id, store_id, product_id, current_stock)
           VALUES ($1, $2, $3, 1500)`,
          [tenantId, loja, produto],
        )
        const troca = como(admin, loja)
          .patch(`/products/${produto}`)
          .send({ unit: 'un' })
          .then((r) => r)
        await esperarTravaNoBanco(entrada)
        await entrada.query('COMMIT')
        return troca
      })

      // Assert
      expect(resposta.status).toBe(422)
      expect(await unidadeGravada(produto)).toBe('kg')
    })

    it('CA-9 · operador recebe 403 ao editar e nada é gravado', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const produto = await criarProduto({ tenantId, nome: 'Original', preco: 500 })

      // Act
      const resposta = await como(operador, loja)
        .patch(`/products/${produto}`)
        .send({ name: 'Alterado', salePrice: 1 })

      // Assert
      expect(resposta.status).toBe(403)
      expect(await produtoGravado(produto)).toMatchObject({ name: 'Original', sale_price: '500' })
    })

    it('CA-2 · trocar o SKU para um já usado responde 409', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      await criarProduto({ tenantId, sku: 'ABC-1' })
      const outro = await criarProduto({ tenantId, sku: 'XYZ-9' })

      // Act
      const resposta = await como(admin, loja).patch(`/products/${outro}`).send({ sku: 'Abc-1' })

      // Assert
      expect(resposta.status).toBe(409)
      expect(resposta.body.message).toBe('Já existe um produto com este SKU')
    })

    it('CA-3 · trocar o código de barras para um já usado responde 409', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      await criarProduto({ tenantId, barcode: '7891000100103' })
      const outro = await criarProduto({ tenantId, barcode: '7891000100110' })

      // Act
      const resposta = await como(admin, loja)
        .patch(`/products/${outro}`)
        .send({ barcode: '7891000100103' })

      // Assert
      expect(resposta.status).toBe(409)
      expect(resposta.body.message).toBe('Código de barras já cadastrado')
    })

    it('nome nulo responde 400 e nada é gravado', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId, nome: 'Mantido' })

      // Act
      const resposta = await como(admin, loja).patch(`/products/${produto}`).send({ name: null })

      // Assert
      expect(resposta.status).toBe(400)
      expect((await produtoGravado(produto)).name).toBe('Mantido')
    })

    it('produto de outro tenant responde 404 e nada é gravado', async () => {
      // Arrange
      const alheio = await criarProduto({ tenantId: await criarTenant('Vizinha'), nome: 'Dela' })
      const { loja, admin } = await empresa()

      // Act
      const resposta = await como(admin, loja).patch(`/products/${alheio}`).send({ name: 'Meu' })

      // Assert
      expect(resposta.status).toBe(404)
      expect((await produtoGravado(alheio)).name).toBe('Dela')
    })
  })

  describe('DELETE /products/:id', () => {
    it('administrador exclui produto sem vendas e recebe 204', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })
      await definirSaldo(tenantId, loja, produto, 0)

      // Act
      const resposta = await como(admin, loja).delete(`/products/${produto}`)

      // Assert
      expect(resposta.status).toBe(204)
      expect(await quantosProdutos(tenantId)).toBe(0)
    })

    it('operador recebe 403 ao excluir e nada é apagado', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      await criarProduto({ tenantId })
      const produto = await criarProduto({ tenantId })

      // Act
      const resposta = await como(operador, loja).delete(`/products/${produto}`)

      // Assert
      expect(resposta.status).toBe(403)
      expect(await quantosProdutos(tenantId)).toBe(2)
    })

    it('produto de outro tenant responde 404 e nada é apagado', async () => {
      // Arrange
      const vizinha = await criarTenant('Vizinha')
      const alheio = await criarProduto({ tenantId: vizinha })
      const { loja, admin } = await empresa()

      // Act
      const resposta = await como(admin, loja).delete(`/products/${alheio}`)

      // Assert
      expect(resposta.status).toBe(404)
      expect(await quantosProdutos(vizinha)).toBe(1)
    })
  })
})
