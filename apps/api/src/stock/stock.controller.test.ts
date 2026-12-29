import { randomUUID } from 'node:crypto'

import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { criarApp, entrar } from '../test/app.js'
import {
  comoAdmin,
  criarLoja,
  criarProduto,
  criarTenant,
  criarUsuario,
  definirSaldo,
  esperarTravaNoBanco,
  permitirEstoqueNegativo,
} from '../test/cenario.js'

async function estoque(storeId: string, productId: string) {
  return comoAdmin(async (c) => {
    const { rows } = await c.query<{ current_stock: string; average_cost: string }>(
      'SELECT current_stock, average_cost FROM product_stocks WHERE store_id = $1 AND product_id = $2',
      [storeId, productId],
    )
    const linha = rows[0]
    return linha
      ? { saldo: Number(linha.current_stock), custoMedio: Number(linha.average_cost) }
      : { saldo: 0, custoMedio: 0 }
  })
}

async function movimentacoes(productId: string) {
  return comoAdmin(async (c) => {
    const { rows } = await c.query(
      'SELECT * FROM stock_movements WHERE product_id = $1 ORDER BY created_at',
      [productId],
    )
    return rows
  })
}

describe('estoque (SPEC-003)', () => {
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
    const usuarioAdmin = await criarUsuario({ tenantId, papel: 'admin' })
    const admin = (await entrar(app, usuarioAdmin.email)).accessToken
    const operador = (
      await entrar(app, (await criarUsuario({ tenantId, papel: 'operator', lojas: [loja] })).email)
    ).accessToken
    return { tenantId, loja, admin, adminId: usuarioAdmin.id, operador }
  }

  function como(token: string, loja: string) {
    const servidor = app.getHttpServer()
    const comCabecalhos = (r: request.Test) =>
      r.set('Authorization', `Bearer ${token}`).set('X-Store-Id', loja)
    return {
      get: (url: string) => comCabecalhos(request(servidor).get(url)),
      delete: (url: string) => comCabecalhos(request(servidor).delete(url)),
      post: (url: string, chave: string = randomUUID()) =>
        comCabecalhos(request(servidor).post(url)).set('Idempotency-Key', chave),
    }
  }

  describe('POST /stock/entries', () => {
    it('CA-1 · entrada de 10 un a R$ 300,00 sobre 10 un a R$ 20,00 leva a 20 un a R$ 25,00', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })
      await definirSaldo(tenantId, loja, produto, 10000, 200000)

      // Act
      const resposta = await como(admin, loja)
        .post('/stock/entries')
        .send({ productId: produto, quantity: 10000, totalCost: 30000 })

      // Assert
      expect(resposta.status).toBe(201)
      expect(resposta.body).toMatchObject({
        type: 'entry',
        stockAfter: 20000,
        averageCost: 250000,
        averageCostFormatted: 'R$ 25,00',
      })
      expect(await estoque(loja, produto)).toEqual({ saldo: 20000, custoMedio: 250000 })
    })

    it('CA-10 · entrada de 3 un a R$ 10,00 sem saldo grava 33333 e devolve "R$ 3,33"', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })

      // Act
      const resposta = await como(admin, loja)
        .post('/stock/entries')
        .send({ productId: produto, quantity: 3000, totalCost: 1000 })

      // Assert
      expect(resposta.body.averageCostFormatted).toBe('R$ 3,33')
      expect(await estoque(loja, produto)).toEqual({ saldo: 3000, custoMedio: 33333 })
    })

    it('CA-12 · entrada de 1,250 kg soma 1250 ao saldo e devolve "1,250 kg"', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId, unidade: 'kg' })
      await definirSaldo(tenantId, loja, produto, 500, 1000)

      // Act
      const resposta = await como(admin, loja)
        .post('/stock/entries')
        .send({ productId: produto, quantity: 1250, totalCost: 2500 })

      // Assert
      expect(resposta.body.quantityFormatted).toBe('1,250 kg')
      expect((await estoque(loja, produto)).saldo).toBe(1750)
    })

    it('CA-16 · com estoque negativo ligado, entrada de 5 un a R$ 50,00 sobre -2 un leva a 3 un a R$ 10,00', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      await permitirEstoqueNegativo(loja)
      const produto = await criarProduto({ tenantId })
      await definirSaldo(tenantId, loja, produto, -2000, 70000)

      // Act
      await como(admin, loja)
        .post('/stock/entries')
        .send({ productId: produto, quantity: 5000, totalCost: 5000 })

      // Assert
      expect(await estoque(loja, produto)).toEqual({ saldo: 3000, custoMedio: 100000 })
    })

    it('CA-6 · operador recebe 403 e nenhuma movimentação é criada', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const produto = await criarProduto({ tenantId })

      // Act
      const resposta = await como(operador, loja)
        .post('/stock/entries')
        .send({ productId: produto, quantity: 1000, totalCost: 100 })

      // Assert
      expect(resposta.status).toBe(403)
      expect(await movimentacoes(produto)).toHaveLength(0)
    })

    it('CA-9 · quantidade zero responde 400 e nenhuma movimentação é criada', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })

      // Act
      const resposta = await como(admin, loja)
        .post('/stock/entries')
        .send({ productId: produto, quantity: 0, totalCost: 100 })

      // Assert
      expect(resposta.status).toBe(400)
      expect(resposta.body.fields).toEqual({ quantity: 'Informe uma quantidade maior que zero' })
      expect(await movimentacoes(produto)).toHaveLength(0)
    })

    it('CA-9 · quantidade negativa responde 400 e nenhuma movimentação é criada', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })

      // Act
      const resposta = await como(admin, loja)
        .post('/stock/entries')
        .send({ productId: produto, quantity: -1000, totalCost: 100 })

      // Assert
      expect(resposta.status).toBe(400)
      expect(await movimentacoes(produto)).toHaveLength(0)
    })

    it('CA-9 · custo total negativo responde 400 e nenhuma movimentação é criada', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })

      // Act
      const resposta = await como(admin, loja)
        .post('/stock/entries')
        .send({ productId: produto, quantity: 1000, totalCost: -1 })

      // Assert
      expect(resposta.status).toBe(400)
      expect(resposta.body.fields).toEqual({
        totalCost: 'Informe um custo total igual ou maior que zero',
      })
      expect(await movimentacoes(produto)).toHaveLength(0)
    })

    it('CA-13 · quantidade fracionária em produto por unidade responde 400 sem movimentação', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId, unidade: 'un' })

      // Act
      const resposta = await como(admin, loja)
        .post('/stock/entries')
        .send({ productId: produto, quantity: 1500, totalCost: 100 })

      // Assert
      expect(resposta.status).toBe(400)
      expect(resposta.body.fields).toEqual({
        quantity: 'Informe uma quantidade inteira para produto vendido por unidade',
      })
      expect(await movimentacoes(produto)).toHaveLength(0)
    })

    it('CA-14 · repetir a entrada com a mesma chave e o mesmo corpo responde 200 com a original', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })
      const chave = randomUUID()
      const corpo = { productId: produto, quantity: 2000, totalCost: 1000 }
      const original = await como(admin, loja).post('/stock/entries', chave).send(corpo)

      // Act
      const repetida = await como(admin, loja).post('/stock/entries', chave).send(corpo)

      // Assert
      expect(original.status).toBe(201)
      expect(repetida.status).toBe(200)
      expect(repetida.body).toEqual(original.body)
      expect(await estoque(loja, produto)).toEqual({ saldo: 2000, custoMedio: 50000 })
    })

    it('CA-15 · a mesma chave com outro corpo responde 422 e nada é gravado', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })
      const chave = randomUUID()
      await como(admin, loja)
        .post('/stock/entries', chave)
        .send({ productId: produto, quantity: 2000, totalCost: 1000 })

      // Act
      const resposta = await como(admin, loja)
        .post('/stock/entries', chave)
        .send({ productId: produto, quantity: 3000, totalCost: 1000 })

      // Assert
      expect(resposta.status).toBe(422)
      expect(resposta.body.message).toBe('Esta operação já foi registrada com outros dados')
      expect(await movimentacoes(produto)).toHaveLength(1)
      expect((await estoque(loja, produto)).saldo).toBe(2000)
    })

    it('a entrada fracionada espera a troca para un em andamento e é recusada', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId, unidade: 'kg' })

      // Act
      const resposta = await comoAdmin(async (troca) => {
        await troca.query('BEGIN')
        await troca.query(`UPDATE products SET unit = 'un' WHERE id = $1`, [produto])
        const entrada = como(admin, loja)
          .post('/stock/entries')
          .send({ productId: produto, quantity: 1500, totalCost: 1000 })
          .then((r) => r)
        await esperarTravaNoBanco(troca)
        await troca.query('COMMIT')
        return entrada
      })

      // Assert
      expect(resposta.status).toBe(400)
      expect(await movimentacoes(produto)).toHaveLength(0)
    })

    it('CA-14 · duas requisições simultâneas com a mesma chave e o mesmo corpo gravam uma vez só', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })
      const chave = randomUUID()
      const corpo = { productId: produto, quantity: 2000, totalCost: 1000 }

      // Act
      const respostas = await Promise.all([
        como(admin, loja).post('/stock/entries', chave).send(corpo),
        como(admin, loja).post('/stock/entries', chave).send(corpo),
      ])

      // Assert
      expect(respostas.map((r) => r.status).sort()).toEqual([200, 201])
      expect(await movimentacoes(produto)).toHaveLength(1)
      expect((await estoque(loja, produto)).saldo).toBe(2000)
    })

    it('CA-15 · a mesma chave e o mesmo corpo em outra loja responde 422 e nada entra nela', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const lojaB = await criarLoja(tenantId, 'Loja B')
      const produto = await criarProduto({ tenantId })
      const chave = randomUUID()
      const corpo = { productId: produto, quantity: 2000, totalCost: 1000 }
      await como(admin, loja).post('/stock/entries', chave).send(corpo)

      // Act
      const resposta = await como(admin, lojaB).post('/stock/entries', chave).send(corpo)

      // Assert
      expect(resposta.status).toBe(422)
      expect((await estoque(lojaB, produto)).saldo).toBe(0)
    })

    it('CA-14 · a repetição responde 200 mesmo que a unidade do produto tenha mudado depois', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId, unidade: 'kg' })
      const chave = randomUUID()
      const corpo = { productId: produto, quantity: 1500, totalCost: 1000 }
      await como(admin, loja).post('/stock/entries', chave).send(corpo)
      await comoAdmin((c) => c.query(`UPDATE products SET unit = 'un' WHERE id = $1`, [produto]))

      // Act
      const repetida = await como(admin, loja).post('/stock/entries', chave).send(corpo)

      // Assert
      expect(repetida.status).toBe(200)
    })

    it('sem o cabeçalho Idempotency-Key responde 400 e nada é gravado', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })

      // Act
      const resposta = await request(app.getHttpServer())
        .post('/stock/entries')
        .set('Authorization', `Bearer ${admin}`)
        .set('X-Store-Id', loja)
        .send({ productId: produto, quantity: 1000, totalCost: 100 })

      // Assert
      expect(resposta.status).toBe(400)
      expect(resposta.body.message).toBe('Envie o cabeçalho Idempotency-Key com um UUID')
      expect(await movimentacoes(produto)).toHaveLength(0)
    })

    it('produto de outro tenant responde 404', async () => {
      // Arrange
      const alheio = await criarProduto({ tenantId: await criarTenant('Vizinha') })
      const { loja, admin } = await empresa()

      // Act
      const resposta = await como(admin, loja)
        .post('/stock/entries')
        .send({ productId: alheio, quantity: 1000, totalCost: 100 })

      // Assert
      expect(resposta.status).toBe(404)
      expect(await movimentacoes(alheio)).toHaveLength(0)
    })
  })

  describe('POST /stock/adjustments', () => {
    it('CA-2 · ajuste negativo diminui o saldo e mantém o custo médio', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })
      await definirSaldo(tenantId, loja, produto, 10000, 200000)

      // Act
      const resposta = await como(admin, loja)
        .post('/stock/adjustments')
        .send({ productId: produto, quantity: -3000, reason: 'Avaria' })

      // Assert
      expect(resposta.status).toBe(201)
      expect(await estoque(loja, produto)).toEqual({ saldo: 7000, custoMedio: 200000 })
    })

    it('ajuste positivo soma ao saldo e mantém o custo médio', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })
      await definirSaldo(tenantId, loja, produto, 10000, 200000)

      // Act
      await como(admin, loja)
        .post('/stock/adjustments')
        .send({ productId: produto, quantity: 2000, reason: 'Contagem' })

      // Assert
      expect(await estoque(loja, produto)).toEqual({ saldo: 12000, custoMedio: 200000 })
    })

    it('CA-4 · ajuste de -6 un com saldo 5 un responde 422 "Estoque insuficiente" e o saldo fica', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })
      await definirSaldo(tenantId, loja, produto, 5000, 1000)

      // Act
      const resposta = await como(admin, loja)
        .post('/stock/adjustments')
        .send({ productId: produto, quantity: -6000, reason: 'Contagem' })

      // Assert
      expect(resposta.status).toBe(422)
      expect(resposta.body.message).toBe('Estoque insuficiente')
      expect((await estoque(loja, produto)).saldo).toBe(5000)
      expect(await movimentacoes(produto)).toHaveLength(0)
    })

    it('com o estoque negativo ligado na loja, o ajuste pode deixar o saldo negativo', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })
      await definirSaldo(tenantId, loja, produto, 5000, 1000)
      await permitirEstoqueNegativo(loja)

      // Act
      const resposta = await como(admin, loja)
        .post('/stock/adjustments')
        .send({ productId: produto, quantity: -6000, reason: 'Contagem' })

      // Assert
      expect(resposta.status).toBe(201)
      expect((await estoque(loja, produto)).saldo).toBe(-1000)
    })

    it('CA-5 · o ajuste grava loja, tipo, quantidade, saldos, motivo, usuário e data/hora', async () => {
      // Arrange
      const { tenantId, loja, admin, adminId } = await empresa()
      const produto = await criarProduto({ tenantId })
      await definirSaldo(tenantId, loja, produto, 5000, 1000)

      // Act
      await como(admin, loja)
        .post('/stock/adjustments')
        .send({ productId: produto, quantity: -2000, reason: 'Avaria na entrega' })

      // Assert
      const [movimentacao] = await movimentacoes(produto)
      expect(movimentacao).toMatchObject({
        store_id: loja,
        type: 'adjustment',
        quantity: '-2000',
        stock_before: '5000',
        stock_after: '3000',
        reason: 'Avaria na entrega',
        user_id: adminId,
      })
      expect(movimentacao.created_at).toBeInstanceOf(Date)
    })

    it('CA-6 · operador recebe 403 e nenhuma movimentação é criada', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const produto = await criarProduto({ tenantId })
      await definirSaldo(tenantId, loja, produto, 5000)

      // Act
      const resposta = await como(operador, loja)
        .post('/stock/adjustments')
        .send({ productId: produto, quantity: -1000, reason: 'Avaria' })

      // Assert
      expect(resposta.status).toBe(403)
      expect(await movimentacoes(produto)).toHaveLength(0)
    })

    it('CA-8 · dois ajustes simultâneos que passariam do saldo: um é recusado e o saldo não fica negativo', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })
      await definirSaldo(tenantId, loja, produto, 5000, 1000)
      const ajuste = { productId: produto, quantity: -3000, reason: 'Retirada' }

      // Act
      const respostas = await Promise.all([
        como(admin, loja).post('/stock/adjustments').send(ajuste),
        como(admin, loja).post('/stock/adjustments').send(ajuste),
      ])

      // Assert
      expect(respostas.map((r) => r.status).sort()).toEqual([201, 422])
      expect((await estoque(loja, produto)).saldo).toBe(2000)
    })

    it('CA-14 · repetir o ajuste com a mesma chave e o mesmo corpo não muda o saldo de novo', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })
      await definirSaldo(tenantId, loja, produto, 5000, 1000)
      const chave = randomUUID()
      const corpo = { productId: produto, quantity: -1000, reason: 'Avaria' }
      const original = await como(admin, loja).post('/stock/adjustments', chave).send(corpo)

      // Act
      const repetida = await como(admin, loja).post('/stock/adjustments', chave).send(corpo)

      // Assert
      expect(repetida.status).toBe(200)
      expect(repetida.body.id).toBe(original.body.id)
      expect((await estoque(loja, produto)).saldo).toBe(4000)
    })

    it('CA-15 · a chave de uma entrada reaproveitada num ajuste responde 422', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })
      const chave = randomUUID()
      await como(admin, loja)
        .post('/stock/entries', chave)
        .send({ productId: produto, quantity: 2000, totalCost: 1000 })

      // Act
      const resposta = await como(admin, loja)
        .post('/stock/adjustments', chave)
        .send({ productId: produto, quantity: -1000, reason: 'Avaria' })

      // Assert
      expect(resposta.status).toBe(422)
      expect(resposta.body.message).toBe('Esta operação já foi registrada com outros dados')
      expect((await estoque(loja, produto)).saldo).toBe(2000)
    })

    it('sem motivo responde 400', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })

      // Act
      const resposta = await como(admin, loja)
        .post('/stock/adjustments')
        .send({ productId: produto, quantity: 1000, reason: '  ' })

      // Assert
      expect(resposta.status).toBe(400)
      expect(resposta.body.fields).toEqual({ reason: 'Informe o motivo do ajuste' })
    })

    it('quantidade zero responde 400', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })

      // Act
      const resposta = await como(admin, loja)
        .post('/stock/adjustments')
        .send({ productId: produto, quantity: 0, reason: 'Contagem' })

      // Assert
      expect(resposta.status).toBe(400)
      expect(resposta.body.fields).toEqual({
        quantity: 'Informe uma quantidade diferente de zero',
      })
    })
  })

  describe('GET /products/:id/stock-movements', () => {
    it('lista as movimentações da loja selecionada, da mais recente para a mais antiga', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const lojaB = await criarLoja(tenantId, 'Loja B')
      const produto = await criarProduto({ tenantId })
      await como(admin, loja)
        .post('/stock/entries')
        .send({ productId: produto, quantity: 2000, totalCost: 1000 })
      await como(admin, loja)
        .post('/stock/adjustments')
        .send({ productId: produto, quantity: -1000, reason: 'Avaria' })
      await como(admin, lojaB)
        .post('/stock/entries')
        .send({ productId: produto, quantity: 9000, totalCost: 9000 })

      // Act
      const resposta = await como(admin, loja).get(`/products/${produto}/stock-movements`)

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body).toMatchObject([
        { type: 'adjustment', quantity: -1000, quantityFormatted: '-1 un', reason: 'Avaria' },
        { type: 'entry', quantity: 2000, totalCostFormatted: 'R$ 10,00' },
      ])
    })

    it('sem movimentações, responde uma lista vazia', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })

      // Act
      const resposta = await como(admin, loja).get(`/products/${produto}/stock-movements`)

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body).toEqual([])
    })

    it('operador recebe 403, porque o histórico mostra custos', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const produto = await criarProduto({ tenantId })

      // Act
      const resposta = await como(operador, loja).get(`/products/${produto}/stock-movements`)

      // Assert
      expect(resposta.status).toBe(403)
    })
  })

  describe('DELETE /products/:id', () => {
    it('produto com movimentações de estoque responde 422 e não é excluído', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const produto = await criarProduto({ tenantId })
      await como(admin, loja)
        .post('/stock/entries')
        .send({ productId: produto, quantity: 1000, totalCost: 100 })

      // Act
      const resposta = await como(admin, loja).delete(`/products/${produto}`)

      // Assert
      expect(resposta.status).toBe(422)
      expect(resposta.body.message).toBe(
        'Produto com movimentações de estoque não pode ser excluído; inative-o',
      )
      expect(await movimentacoes(produto)).toHaveLength(1)
    })
  })
})
