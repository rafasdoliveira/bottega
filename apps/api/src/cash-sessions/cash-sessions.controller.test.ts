import { randomUUID } from 'node:crypto'

import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { criarApp, entrar } from '../test/app.js'
import { comoAdmin, criarLoja, criarTenant, criarUsuario } from '../test/cenario.js'

interface NovaSessao {
  tenantId: string
  storeId: string
  userId: string
  valorInicial?: number
  abertaEm?: string
}

async function abrirSessao({
  tenantId,
  storeId,
  userId,
  valorInicial = 10000,
  abertaEm,
}: NovaSessao) {
  return comoAdmin(async (c) => {
    const { rows } = await c.query<{ id: string }>(
      `INSERT INTO cash_sessions (tenant_id, store_id, user_id, opening_amount, opened_at)
       VALUES ($1, $2, $3, $4, coalesce($5::timestamptz, now())) RETURNING id`,
      [tenantId, storeId, userId, valorInicial, abertaEm ?? null],
    )
    return rows[0]!.id
  })
}

/** Venda em dinheiro ou estorno gravados como a SPEC-004 e a SPEC-006 vão gravar. */
async function movimentoDeVenda(
  tenantId: string,
  sessaoId: string,
  userId: string,
  tipo: 'sale' | 'refund',
  valor: number,
) {
  await comoAdmin((c) =>
    c.query(
      `INSERT INTO cash_movements (tenant_id, cash_session_id, user_id, type, amount)
       VALUES ($1, $2, $3, $4, $5)`,
      [tenantId, sessaoId, userId, tipo, valor],
    ),
  )
}

async function sessaoGravada(id: string) {
  return comoAdmin(async (c) => {
    const { rows } = await c.query('SELECT * FROM cash_sessions WHERE id = $1', [id])
    return rows[0]
  })
}

async function movimentacoesManuais(sessaoId: string) {
  return comoAdmin(async (c) => {
    const { rows } = await c.query(
      `SELECT * FROM cash_movements WHERE cash_session_id = $1 AND type IN ('entry', 'withdrawal')`,
      [sessaoId],
    )
    return rows
  })
}

describe('caixa (SPEC-005)', () => {
  let app: INestApplication

  beforeAll(async () => {
    app = await criarApp()
  })

  afterAll(async () => {
    await app.close()
  })

  async function pessoa(tenantId: string, papel: 'admin' | 'operator', lojas: string[] = []) {
    const usuario = await criarUsuario({ tenantId, papel, lojas })
    return { id: usuario.id, token: (await entrar(app, usuario.email)).accessToken }
  }

  async function empresa() {
    const tenantId = await criarTenant()
    const loja = await criarLoja(tenantId, 'Loja A')
    const admin = await pessoa(tenantId, 'admin')
    const operador = await pessoa(tenantId, 'operator', [loja])
    const outroOperador = await pessoa(tenantId, 'operator', [loja])
    return { tenantId, loja, admin, operador, outroOperador }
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
      movimentar: (sessaoId: string, chave: string = randomUUID()) =>
        comCabecalhos(request(servidor).post(`/cash-sessions/${sessaoId}/movements`)).set(
          'Idempotency-Key',
          chave,
        ),
    }
  }

  describe('POST /cash-sessions', () => {
    it('CA-1 · operador sem caixa aberto abre o caixa e recebe 201 com a sessão aberta', async () => {
      // Arrange
      const { loja, operador } = await empresa()

      // Act
      const resposta = await como(operador.token, loja)
        .post('/cash-sessions')
        .send({ openingAmount: 10000 })

      // Assert
      expect(resposta.status).toBe(201)
      expect(await sessaoGravada(resposta.body.id)).toMatchObject({
        status: 'open',
        user_id: operador.id,
        store_id: loja,
        opening_amount: '10000',
      })
      expect((await sessaoGravada(resposta.body.id)).opened_at).toBeInstanceOf(Date)
    })

    it('CA-2 · com caixa aberto na mesma loja, abrir outro responde 409', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      await abrirSessao({ tenantId, storeId: loja, userId: operador.id })

      // Act
      const resposta = await como(operador.token, loja)
        .post('/cash-sessions')
        .send({ openingAmount: 5000 })

      // Assert
      expect(resposta.status).toBe(409)
      expect(resposta.body.message).toBe('Você já possui um caixa aberto')
    })

    it('valor inicial negativo responde 400', async () => {
      // Arrange
      const { loja, operador } = await empresa()

      // Act
      const resposta = await como(operador.token, loja)
        .post('/cash-sessions')
        .send({ openingAmount: -1 })

      // Assert
      expect(resposta.status).toBe(400)
      expect(resposta.body.fields).toEqual({
        openingAmount: 'Informe um valor inicial igual ou maior que zero',
      })
    })
  })

  describe('GET /cash-sessions/current', () => {
    it('CA-13 · caixa aberto em outro dia continua sendo o atual, com a data no fuso da loja', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      await abrirSessao({
        tenantId,
        storeId: loja,
        userId: operador.id,
        abertaEm: '2026-12-02T08:00:00-03:00',
      })

      // Act
      const resposta = await como(operador.token, loja).get('/cash-sessions/current')

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body).toMatchObject({
        status: 'open',
        openedAtFormatted: '02/12 às 08:00',
        openedOnAnotherDay: true,
      })
    })

    it('sem caixa aberto responde 404 "Nenhum caixa aberto"', async () => {
      // Arrange
      const { loja, operador } = await empresa()

      // Act
      const resposta = await como(operador.token, loja).get('/cash-sessions/current')

      // Assert
      expect(resposta.status).toBe(404)
      expect(resposta.body.message).toBe('Nenhum caixa aberto')
    })
  })

  describe('POST /cash-sessions/:id/movements', () => {
    it('CA-3 · entrada manual cria a movimentação ligada à sessão e ao usuário', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })

      // Act
      const resposta = await como(operador.token, loja)
        .movimentar(sessao)
        .send({ type: 'entry', amount: 2000, description: 'Troco extra' })

      // Assert
      expect(resposta.status).toBe(201)
      expect(await movimentacoesManuais(sessao)).toMatchObject([
        {
          cash_session_id: sessao,
          user_id: operador.id,
          type: 'entry',
          amount: '2000',
          description: 'Troco extra',
        },
      ])
    })

    it('CA-3 · saída manual cria a movimentação ligada à sessão e ao usuário', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })

      // Act
      await como(operador.token, loja)
        .movimentar(sessao)
        .send({ type: 'withdrawal', amount: 3000, description: 'Pagamento de entrega' })

      // Assert
      expect(await movimentacoesManuais(sessao)).toMatchObject([
        { user_id: operador.id, type: 'withdrawal', amount: '3000' },
      ])
    })

    it('CA-4 · valor zero responde 400 e nada é gravado', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })

      // Act
      const resposta = await como(operador.token, loja)
        .movimentar(sessao)
        .send({ type: 'entry', amount: 0, description: 'Zero' })

      // Assert
      expect(resposta.status).toBe(400)
      expect(resposta.body.fields).toEqual({ amount: 'Informe um valor maior que zero' })
      expect(await movimentacoesManuais(sessao)).toHaveLength(0)
    })

    it('CA-4 · valor negativo responde 400 e nada é gravado', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })

      // Act
      const resposta = await como(operador.token, loja)
        .movimentar(sessao)
        .send({ type: 'withdrawal', amount: -100, description: 'Negativo' })

      // Assert
      expect(resposta.status).toBe(400)
      expect(await movimentacoesManuais(sessao)).toHaveLength(0)
    })

    it('CA-7 · em caixa fechado responde 422 "Este caixa está fechado" e nada é gravado', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })
      await como(operador.token, loja)
        .post(`/cash-sessions/${sessao}/close`)
        .send({ countedAmount: 10000 })

      // Act
      const resposta = await como(operador.token, loja)
        .movimentar(sessao)
        .send({ type: 'entry', amount: 1000, description: 'Depois do fechamento' })

      // Assert
      expect(resposta.status).toBe(422)
      expect(resposta.body.message).toBe('Este caixa está fechado')
      expect(await movimentacoesManuais(sessao)).toHaveLength(0)
    })

    it('CA-11 · repetir com a mesma chave e o mesmo corpo responde 200 com a original', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })
      const chave = randomUUID()
      const corpo = { type: 'entry', amount: 2000, description: 'Troco extra' }
      const original = await como(operador.token, loja).movimentar(sessao, chave).send(corpo)

      // Act
      const repetida = await como(operador.token, loja).movimentar(sessao, chave).send(corpo)

      // Assert
      expect(original.status).toBe(201)
      expect(repetida.status).toBe(200)
      expect(repetida.body).toEqual(original.body)
      expect(await movimentacoesManuais(sessao)).toHaveLength(1)
    })

    it('CA-12 · a mesma chave com outro corpo responde 422 e nada é gravado', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })
      const chave = randomUUID()
      await como(operador.token, loja)
        .movimentar(sessao, chave)
        .send({ type: 'entry', amount: 2000, description: 'Troco extra' })

      // Act
      const resposta = await como(operador.token, loja)
        .movimentar(sessao, chave)
        .send({ type: 'entry', amount: 2500, description: 'Troco extra' })

      // Assert
      expect(resposta.status).toBe(422)
      expect(resposta.body.message).toBe('Esta operação já foi registrada com outros dados')
      expect(await movimentacoesManuais(sessao)).toHaveLength(1)
    })

    it('CA-14 · saída maior que o dinheiro esperado responde 422 e nada é gravado', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({
        tenantId,
        storeId: loja,
        userId: operador.id,
        valorInicial: 10000,
      })
      await movimentoDeVenda(tenantId, sessao, operador.id, 'sale', 5000)

      // Act
      const resposta = await como(operador.token, loja)
        .movimentar(sessao)
        .send({ type: 'withdrawal', amount: 20000, description: 'Depósito' })

      // Assert
      expect(resposta.status).toBe(422)
      expect(resposta.body.message).toBe('Valor maior que o dinheiro disponível no caixa')
      expect(await movimentacoesManuais(sessao)).toHaveLength(0)
    })

    it('duas saídas simultâneas que passariam do dinheiro esperado: uma é recusada', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({
        tenantId,
        storeId: loja,
        userId: operador.id,
        valorInicial: 10000,
      })
      const saida = { type: 'withdrawal', amount: 6000, description: 'Depósito' }

      // Act
      const respostas = await Promise.all([
        como(operador.token, loja).movimentar(sessao).send(saida),
        como(operador.token, loja).movimentar(sessao).send(saida),
      ])

      // Assert
      expect(respostas.map((r) => r.status).sort()).toEqual([201, 422])
      expect(await movimentacoesManuais(sessao)).toHaveLength(1)
    })

    it('o administrador também não movimenta o caixa de um operador: 403', async () => {
      // Arrange
      const { tenantId, loja, admin, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })

      // Act
      const resposta = await como(admin.token, loja)
        .movimentar(sessao)
        .send({ type: 'entry', amount: 1000, description: 'Alheia' })

      // Assert
      expect(resposta.status).toBe(403)
      expect(await movimentacoesManuais(sessao)).toHaveLength(0)
    })

    it('sessão de outra loja do mesmo tenant responde 404', async () => {
      // Arrange
      const { tenantId, loja, admin } = await empresa()
      const lojaB = await criarLoja(tenantId, 'Loja B')
      const sessao = await abrirSessao({ tenantId, storeId: lojaB, userId: admin.id })

      // Act
      const resposta = await como(admin.token, loja)
        .movimentar(sessao)
        .send({ type: 'entry', amount: 1000, description: 'Outra loja' })

      // Assert
      expect(resposta.status).toBe(404)
      expect(await movimentacoesManuais(sessao)).toHaveLength(0)
    })

    it('CA-11 · duas requisições simultâneas com a mesma chave e o mesmo corpo gravam uma vez só', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })
      const chave = randomUUID()
      const corpo = { type: 'entry', amount: 2000, description: 'Troco extra' }

      // Act
      const respostas = await Promise.all([
        como(operador.token, loja).movimentar(sessao, chave).send(corpo),
        como(operador.token, loja).movimentar(sessao, chave).send(corpo),
      ])

      // Assert
      expect(respostas.map((r) => r.status).sort()).toEqual([200, 201])
      expect(await movimentacoesManuais(sessao)).toHaveLength(1)
    })

    it('CA-11 · a repetição depois do fechamento responde 200 com a original', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })
      const chave = randomUUID()
      const corpo = { type: 'entry', amount: 2000, description: 'Troco extra' }
      const original = await como(operador.token, loja).movimentar(sessao, chave).send(corpo)
      await como(operador.token, loja)
        .post(`/cash-sessions/${sessao}/close`)
        .send({ countedAmount: 12000 })

      // Act
      const repetida = await como(operador.token, loja).movimentar(sessao, chave).send(corpo)

      // Assert
      expect(repetida.status).toBe(200)
      expect(repetida.body.id).toBe(original.body.id)
    })

    it('outro operador não movimenta a sessão alheia: 403', async () => {
      // Arrange
      const { tenantId, loja, operador, outroOperador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })

      // Act
      const resposta = await como(outroOperador.token, loja)
        .movimentar(sessao)
        .send({ type: 'entry', amount: 1000, description: 'Alheia' })

      // Assert
      expect(resposta.status).toBe(403)
      expect(await movimentacoesManuais(sessao)).toHaveLength(0)
    })

    it('sessão de outro tenant responde 404', async () => {
      // Arrange
      const vizinha = await criarTenant('Vizinha')
      const lojaVizinha = await criarLoja(vizinha)
      const dono = await criarUsuario({ tenantId: vizinha, papel: 'admin' })
      const alheia = await abrirSessao({ tenantId: vizinha, storeId: lojaVizinha, userId: dono.id })
      const { loja, admin } = await empresa()

      // Act
      const resposta = await como(admin.token, loja)
        .movimentar(alheia)
        .send({ type: 'entry', amount: 1000, description: 'Alheia' })

      // Assert
      expect(resposta.status).toBe(404)
    })
  })

  describe('GET /cash-sessions/:id/summary', () => {
    it('CA-5 · resumo traz valor inicial, vendas em dinheiro, entradas, saídas e o esperado em dinheiro', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({
        tenantId,
        storeId: loja,
        userId: operador.id,
        valorInicial: 10000,
      })
      await movimentoDeVenda(tenantId, sessao, operador.id, 'sale', 8000)
      await como(operador.token, loja)
        .movimentar(sessao)
        .send({ type: 'entry', amount: 2000, description: 'Troco extra' })
      await como(operador.token, loja)
        .movimentar(sessao)
        .send({ type: 'withdrawal', amount: 5000, description: 'Depósito' })

      // Act
      const resposta = await como(operador.token, loja).get(`/cash-sessions/${sessao}/summary`)

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body).toMatchObject({
        openingAmountFormatted: 'R$ 100,00',
        cashSalesFormatted: 'R$ 80,00',
        manualEntriesFormatted: 'R$ 20,00',
        manualWithdrawalsFormatted: 'R$ 50,00',
        expectedCash: 15000,
        expectedCashFormatted: 'R$ 150,00',
      })
    })

    it('o estorno em dinheiro reduz o esperado', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({
        tenantId,
        storeId: loja,
        userId: operador.id,
        valorInicial: 10000,
      })
      await movimentoDeVenda(tenantId, sessao, operador.id, 'sale', 8000)
      await movimentoDeVenda(tenantId, sessao, operador.id, 'refund', 3000)

      // Act
      const resposta = await como(operador.token, loja).get(`/cash-sessions/${sessao}/summary`)

      // Assert
      expect(resposta.body).toMatchObject({ cashRefunds: 3000, expectedCash: 15000 })
    })

    it('o administrador consulta o resumo do caixa de um operador', async () => {
      // Arrange
      const { tenantId, loja, admin, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })

      // Act
      const resposta = await como(admin.token, loja).get(`/cash-sessions/${sessao}/summary`)

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body.expectedCash).toBe(10000)
    })

    it('o resumo da sessão fechada traz o esperado gravado no fechamento', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({
        tenantId,
        storeId: loja,
        userId: operador.id,
        valorInicial: 10000,
      })
      await como(operador.token, loja)
        .post(`/cash-sessions/${sessao}/close`)
        .send({ countedAmount: 10000 })
      // Um movimento que escapou da trava: só esta conexão desliga os triggers, para gravá-lo
      await comoAdmin(async (c) => {
        await c.query('SET session_replication_role = replica')
        await c.query(
          `INSERT INTO cash_movements (tenant_id, cash_session_id, user_id, type, amount)
           VALUES ($1, $2, $3, 'sale', 2345)`,
          [tenantId, sessao, operador.id],
        )
      })

      // Act
      const resposta = await como(operador.token, loja).get(`/cash-sessions/${sessao}/summary`)

      // Assert
      expect(resposta.body.expectedCash).toBe(10000)
    })

    it('CA-9 · operador consultando o resumo de outro operador recebe 403', async () => {
      // Arrange
      const { tenantId, loja, operador, outroOperador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })

      // Act
      const resposta = await como(outroOperador.token, loja).get(`/cash-sessions/${sessao}/summary`)

      // Assert
      expect(resposta.status).toBe(403)
    })
  })

  describe('POST /cash-sessions/:id/close', () => {
    it('CA-6 · esperado R$ 150,00 e contado R$ 145,00 fecha com diferença de -R$ 5,00', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({
        tenantId,
        storeId: loja,
        userId: operador.id,
        valorInicial: 10000,
      })
      await movimentoDeVenda(tenantId, sessao, operador.id, 'sale', 5000)

      // Act
      const resposta = await como(operador.token, loja)
        .post(`/cash-sessions/${sessao}/close`)
        .send({ countedAmount: 14500 })

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body).toMatchObject({
        status: 'closed',
        difference: -500,
        differenceFormatted: '-R$ 5,00',
      })
      expect(await sessaoGravada(sessao)).toMatchObject({
        status: 'closed',
        expected_amount: '15000',
        counted_amount: '14500',
        difference: '-500',
        closed_by: operador.id,
      })
    })

    it('CA-9 · operador fechando a sessão de outro operador recebe 403 e ela continua aberta', async () => {
      // Arrange
      const { tenantId, loja, operador, outroOperador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })

      // Act
      const resposta = await como(outroOperador.token, loja)
        .post(`/cash-sessions/${sessao}/close`)
        .send({ countedAmount: 10000 })

      // Assert
      expect(resposta.status).toBe(403)
      expect((await sessaoGravada(sessao)).status).toBe('open')
    })

    it('CA-15 · administrador fecha a sessão de um operador e fica como quem fechou', async () => {
      // Arrange
      const { tenantId, loja, admin, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })

      // Act
      const resposta = await como(admin.token, loja)
        .post(`/cash-sessions/${sessao}/close`)
        .send({ countedAmount: 10000 })

      // Assert
      expect(resposta.status).toBe(200)
      expect(await sessaoGravada(sessao)).toMatchObject({ status: 'closed', closed_by: admin.id })
    })

    it('fechar de novo responde 409 e o fechamento original fica', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })
      await como(operador.token, loja)
        .post(`/cash-sessions/${sessao}/close`)
        .send({ countedAmount: 10000 })

      // Act
      const resposta = await como(operador.token, loja)
        .post(`/cash-sessions/${sessao}/close`)
        .send({ countedAmount: 1 })

      // Assert
      expect(resposta.status).toBe(409)
      expect(resposta.body.message).toBe('Este caixa já está fechado')
      expect((await sessaoGravada(sessao)).counted_amount).toBe('10000')
    })
  })

  describe('GET /cash-sessions', () => {
    it('CA-10 · a sessão fechada continua no histórico com valores, pessoas e horários', async () => {
      // Arrange
      const { tenantId, loja, admin, operador } = await empresa()
      const sessao = await abrirSessao({
        tenantId,
        storeId: loja,
        userId: operador.id,
        valorInicial: 10000,
      })
      await como(admin.token, loja)
        .post(`/cash-sessions/${sessao}/close`)
        .send({ countedAmount: 9000 })

      // Act
      const resposta = await como(operador.token, loja).get('/cash-sessions')

      // Assert
      expect(resposta.status).toBe(200)
      const [registro] = resposta.body
      expect(registro).toMatchObject({
        id: sessao,
        status: 'closed',
        openingAmount: 10000,
        countedAmount: 9000,
        expectedAmount: 10000,
        difference: -1000,
        user: { id: operador.id },
        closedBy: { id: admin.id },
      })
      expect(registro.openedAt).toEqual(expect.any(String))
      expect(registro.closedAt).toEqual(expect.any(String))
    })

    it('CA-10 · a API não oferece PATCH de sessão', async () => {
      // Arrange
      const { tenantId, loja, admin, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })

      // Act
      const resposta = await como(admin.token, loja)
        .patch(`/cash-sessions/${sessao}`)
        .send({ countedAmount: 1 })

      // Assert
      expect(resposta.status).toBe(404)
      expect((await sessaoGravada(sessao)).counted_amount).toBeNull()
    })

    it('CA-10 · a API não oferece DELETE de sessão', async () => {
      // Arrange
      const { tenantId, loja, admin, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })

      // Act
      const resposta = await como(admin.token, loja).delete(`/cash-sessions/${sessao}`)

      // Assert
      expect(resposta.status).toBe(404)
      expect(await sessaoGravada(sessao)).toBeDefined()
    })

    it('CA-10 · o banco recusa alterar uma sessão fechada', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })
      await como(operador.token, loja)
        .post(`/cash-sessions/${sessao}/close`)
        .send({ countedAmount: 10000 })

      // Act
      const tentativa = comoAdmin((c) =>
        c.query('UPDATE cash_sessions SET counted_amount = 1 WHERE id = $1', [sessao]),
      )

      // Assert
      await expect(tentativa).rejects.toThrow('Este caixa está fechado')
      expect((await sessaoGravada(sessao)).counted_amount).toBe('10000')
    })

    it('CA-10 · o banco recusa movimentação numa sessão fechada', async () => {
      // Arrange
      const { tenantId, loja, operador } = await empresa()
      const sessao = await abrirSessao({ tenantId, storeId: loja, userId: operador.id })
      await como(operador.token, loja)
        .post(`/cash-sessions/${sessao}/close`)
        .send({ countedAmount: 10000 })

      // Act
      const tentativa = movimentoDeVenda(tenantId, sessao, operador.id, 'sale', 1000)

      // Assert
      await expect(tentativa).rejects.toThrow('Este caixa está fechado')
    })

    it('o operador vê só as próprias sessões; o administrador vê todas as da loja', async () => {
      // Arrange
      const { tenantId, loja, admin, operador, outroOperador } = await empresa()
      await abrirSessao({ tenantId, storeId: loja, userId: operador.id })
      await abrirSessao({ tenantId, storeId: loja, userId: outroOperador.id })

      // Act
      const [doOperador, doAdmin] = await Promise.all([
        como(operador.token, loja).get('/cash-sessions'),
        como(admin.token, loja).get('/cash-sessions'),
      ])

      // Assert
      expect(doOperador.body.map((s: { user: { id: string } }) => s.user.id)).toEqual([operador.id])
      expect(doAdmin.body).toHaveLength(2)
    })

    it('filtra pelo dia de abertura no fuso da loja', async () => {
      // Arrange
      const { tenantId, loja, admin, operador, outroOperador } = await empresa()
      await abrirSessao({
        tenantId,
        storeId: loja,
        userId: operador.id,
        abertaEm: '2026-12-02T22:30:00-03:00',
      })
      await abrirSessao({
        tenantId,
        storeId: loja,
        userId: outroOperador.id,
        abertaEm: '2026-12-03T08:00:00-03:00',
      })

      // Act
      const resposta = await como(admin.token, loja).get(
        '/cash-sessions?from=2026-12-02&to=2026-12-02',
      )

      // Assert
      expect(resposta.body.map((s: { user: { id: string } }) => s.user.id)).toEqual([operador.id])
    })

    it('período com o início depois do fim responde 400', async () => {
      // Arrange
      const { loja, admin } = await empresa()

      // Act
      const resposta = await como(admin.token, loja).get(
        '/cash-sessions?from=2026-12-03&to=2026-12-02',
      )

      // Assert
      expect(resposta.status).toBe(400)
    })
  })
})
