import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { criarApp, entrar } from '../test/app.js'
import {
  comoAdmin,
  criarLoja,
  criarTenant,
  criarUsuario,
  inativarVinculo,
} from '../test/cenario.js'

async function linhaDaLoja(storeId: string) {
  return comoAdmin(async (c) => {
    const loja = await c.query('SELECT name, cnpj, address, phone FROM stores WHERE id = $1', [
      storeId,
    ])
    const configuracoes = await c.query(
      `SELECT require_open_cash_session, allow_negative_stock, operator_max_discount_percent, timezone
       FROM store_settings WHERE store_id = $1`,
      [storeId],
    )
    return { loja: loja.rows[0], configuracoes: configuracoes.rows[0] }
  })
}

describe('configuração da loja (SPEC-008)', () => {
  let app: INestApplication
  let tenantId: string
  let admin: string
  let operador: string
  let lojaDoOperador: string

  beforeAll(async () => {
    app = await criarApp()
    tenantId = await criarTenant('Empresa Fictícia')
    lojaDoOperador = await criarLoja(tenantId, 'Loja Centro')
    const { email: emailAdmin } = await criarUsuario({ tenantId, papel: 'admin' })
    const { email: emailOperador } = await criarUsuario({
      tenantId,
      papel: 'operator',
      lojas: [lojaDoOperador],
    })
    admin = (await entrar(app, emailAdmin)).accessToken
    operador = (await entrar(app, emailOperador)).accessToken
  })

  afterAll(async () => {
    await app.close()
  })

  function comToken(token: string) {
    return {
      get: (url: string) =>
        request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${token}`),
      post: (url: string) =>
        request(app.getHttpServer()).post(url).set('Authorization', `Bearer ${token}`),
      patch: (url: string) =>
        request(app.getHttpServer()).patch(url).set('Authorization', `Bearer ${token}`),
    }
  }

  describe('PATCH /stores/:id', () => {
    it('CA-1 · administrador salva a loja só com o nome e o valor fica gravado', async () => {
      // Arrange
      const loja = await criarLoja(tenantId, 'Nome Antigo')

      // Act
      const resposta = await comToken(admin).patch(`/stores/${loja}`).send({ name: 'Loja Nova' })

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body).toMatchObject({ name: 'Loja Nova' })
      expect((await linhaDaLoja(loja)).loja.name).toBe('Loja Nova')
    })

    it('CA-1 · administrador salva nome e CNPJ válido e os valores ficam gravados', async () => {
      // Arrange
      const loja = await criarLoja(tenantId)

      // Act
      const resposta = await comToken(admin)
        .patch(`/stores/${loja}`)
        .send({ name: 'Loja Sul', cnpj: '11222333000181' })

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body).toMatchObject({ name: 'Loja Sul', cnpj: '11222333000181' })
      expect((await linhaDaLoja(loja)).loja).toMatchObject({
        name: 'Loja Sul',
        cnpj: '11222333000181',
      })
    })

    it('CA-6 · operador recebe 403 e nada é gravado', async () => {
      // Act
      const resposta = await comToken(operador)
        .patch(`/stores/${lojaDoOperador}`)
        .send({ name: 'Alterada pelo operador' })

      // Assert
      expect(resposta.status).toBe(403)
      expect((await linhaDaLoja(lojaDoOperador)).loja.name).toBe('Loja Centro')
    })

    it('CA-7 · CNPJ com dígitos inválidos responde 400 com o campo e nada é gravado', async () => {
      // Arrange
      const loja = await criarLoja(tenantId, 'Loja Intacta')

      // Act
      const resposta = await comToken(admin)
        .patch(`/stores/${loja}`)
        .send({ name: 'Não deveria gravar', cnpj: '11222333000182' })

      // Assert
      expect(resposta.status).toBe(400)
      expect(resposta.body.fields).toEqual({ cnpj: 'CNPJ inválido' })
      expect((await linhaDaLoja(loja)).loja.name).toBe('Loja Intacta')
    })
  })

  describe('GET e PATCH /stores/:id/settings', () => {
    it('CA-6 · operador recebe 403 ao alterar as configurações e nada é gravado', async () => {
      // Act
      const resposta = await comToken(operador)
        .patch(`/stores/${lojaDoOperador}/settings`)
        .send({ operatorMaxDiscountPercent: 50 })

      // Assert
      expect(resposta.status).toBe(403)
      expect((await linhaDaLoja(lojaDoOperador)).configuracoes.operator_max_discount_percent).toBe(
        10,
      )
    })

    it('CA-7 · desconto de 150% e fuso inexistente respondem 400 com os dois campos e nada é gravado', async () => {
      // Arrange
      const loja = await criarLoja(tenantId)

      // Act
      const resposta = await comToken(admin).patch(`/stores/${loja}/settings`).send({
        operatorMaxDiscountPercent: 150,
        timezone: 'America/Atlantida',
        allowNegativeStock: true,
      })

      // Assert
      expect(resposta.status).toBe(400)
      expect(Object.keys(resposta.body.fields).sort()).toEqual([
        'operatorMaxDiscountPercent',
        'timezone',
      ])
      expect((await linhaDaLoja(loja)).configuracoes.allow_negative_stock).toBe(false)
    })

    it('administrador altera as configurações e recebe os valores gravados', async () => {
      // Arrange
      const loja = await criarLoja(tenantId)

      // Act
      const resposta = await comToken(admin)
        .patch(`/stores/${loja}/settings`)
        .send({ operatorMaxDiscountPercent: 5, timezone: 'America/Manaus' })

      // Assert
      expect(resposta.body).toEqual({
        requireOpenCashSession: true,
        allowNegativeStock: false,
        operatorMaxDiscountPercent: 5,
        timezone: 'America/Manaus',
      })
    })
  })

  describe('acesso à loja', () => {
    it('CA-8 · loja sem telefone nem endereço volta com os campos vazios', async () => {
      // Arrange
      const loja = await criarLoja(tenantId, 'Loja Sem Contato')

      // Act
      const resposta = await comToken(admin).get(`/stores/${loja}`)

      // Assert
      expect(resposta.body).toMatchObject({ address: null, phone: null })
    })

    it('operador lê as configurações da loja em que está vinculado', async () => {
      // Arrange
      const loja = await criarLoja(tenantId, 'Loja do Operador')
      const { email } = await criarUsuario({ tenantId, papel: 'operator', lojas: [loja] })
      const { accessToken } = await entrar(app, email)

      // Act
      const resposta = await comToken(accessToken).get(`/stores/${loja}/settings`)

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body.timezone).toBe('America/Sao_Paulo')
    })

    it('CA-9 · operador sem vínculo com a loja recebe 403 ao acessar os dados dela', async () => {
      // Arrange
      const outraLoja = await criarLoja(tenantId, 'Loja Sem Vínculo')

      // Act
      const resposta = await comToken(operador).get(`/stores/${outraLoja}/settings`)

      // Assert
      expect(resposta.status).toBe(403)
    })

    it('CA-9 · operador desvinculado da loja recebe 403 ao acessá-la', async () => {
      // Arrange
      const loja = await criarLoja(tenantId, 'Loja Que Perdeu o Operador')
      const { id, email } = await criarUsuario({ tenantId, papel: 'operator', lojas: [loja] })
      const { accessToken } = await entrar(app, email)
      await comoAdmin((c) => c.query('DELETE FROM store_users WHERE user_id = $1', [id]))

      // Act
      const resposta = await comToken(accessToken).get(`/stores/${loja}`)

      // Assert
      expect(resposta.status).toBe(403)
    })

    it('CA-9 · operador inativado recebe 403 ao acessar a loja em que estava vinculado', async () => {
      // Arrange
      const loja = await criarLoja(tenantId, 'Loja do Operador Inativado')
      const { id, email } = await criarUsuario({ tenantId, papel: 'operator', lojas: [loja] })
      const { accessToken } = await entrar(app, email)
      await inativarVinculo(id)

      // Act
      const resposta = await comToken(accessToken).get(`/stores/${loja}`)

      // Assert
      expect(resposta.status).toBe(403)
    })
  })

  describe('dados inválidos e loja de outro tenant', () => {
    it('nome nulo responde 400 com o campo e nada é gravado', async () => {
      // Arrange
      const loja = await criarLoja(tenantId, 'Nome Mantido')

      // Act
      const resposta = await comToken(admin).patch(`/stores/${loja}`).send({ name: null })

      // Assert
      expect(resposta.status).toBe(400)
      expect(resposta.body.fields).toEqual({ name: 'Informe o nome da loja' })
      expect((await linhaDaLoja(loja)).loja.name).toBe('Nome Mantido')
    })

    it('nome só com espaços responde 400 com o campo', async () => {
      // Arrange
      const loja = await criarLoja(tenantId)

      // Act
      const resposta = await comToken(admin).patch(`/stores/${loja}`).send({ name: '   ' })

      // Assert
      expect(resposta.status).toBe(400)
      expect(resposta.body.fields).toEqual({ name: 'Informe o nome da loja' })
    })

    it('configuração nula responde 400 com o campo e nada é gravado', async () => {
      // Arrange
      const loja = await criarLoja(tenantId)

      // Act
      const resposta = await comToken(admin)
        .patch(`/stores/${loja}/settings`)
        .send({ requireOpenCashSession: null })

      // Assert
      expect(resposta.status).toBe(400)
      expect(Object.keys(resposta.body.fields)).toEqual(['requireOpenCashSession'])
      expect((await linhaDaLoja(loja)).configuracoes.require_open_cash_session).toBe(true)
    })

    it('alterar loja de outro tenant responde 404 e nada é gravado', async () => {
      // Arrange
      const alheia = await criarLoja(await criarTenant('Empresa Vizinha'), 'Loja Vizinha')

      // Act
      const resposta = await comToken(admin).patch(`/stores/${alheia}`).send({ name: 'Invadida' })

      // Assert
      expect(resposta.status).toBe(404)
      expect((await linhaDaLoja(alheia)).loja.name).toBe('Loja Vizinha')
    })

    it('alterar configurações de loja de outro tenant responde 404 e nada é gravado', async () => {
      // Arrange
      const alheia = await criarLoja(await criarTenant('Outra Empresa Vizinha'))

      // Act
      const resposta = await comToken(admin)
        .patch(`/stores/${alheia}/settings`)
        .send({ allowNegativeStock: true })

      // Assert
      expect(resposta.status).toBe(404)
      expect((await linhaDaLoja(alheia)).configuracoes.allow_negative_stock).toBe(false)
    })
  })

  describe('POST /stores', () => {
    it('CA-15 · administrador cria loja e recebe 201 com as configurações padrão', async () => {
      // Act
      const resposta = await comToken(admin).post('/stores').send({ name: 'Loja Nova' })

      // Assert
      expect(resposta.status).toBe(201)
      expect(resposta.body).toMatchObject({
        name: 'Loja Nova',
        settings: {
          requireOpenCashSession: true,
          allowNegativeStock: false,
          operatorMaxDiscountPercent: 10,
          timezone: 'America/Sao_Paulo',
        },
      })
    })

    it('CA-15 · a loja criada aparece na seleção de lojas do administrador', async () => {
      // Arrange
      const criada = await comToken(admin).post('/stores').send({ name: 'Loja Recém-criada' })

      // Act
      const perfil = await comToken(admin).get('/auth/me')

      // Assert
      expect(perfil.body.stores).toContainEqual({ id: criada.body.id, name: 'Loja Recém-criada' })
    })

    it('operador não cria loja', async () => {
      // Act
      const resposta = await comToken(operador).post('/stores').send({ name: 'Loja do Operador' })

      // Assert
      expect(resposta.status).toBe(403)
    })
  })

  it('CA-17 · administrador de tenant com duas lojas vê as duas em /auth/me sem vínculo em store_users', async () => {
    // Arrange
    const outroTenant = await criarTenant('Empresa com Duas Lojas')
    const primeira = await criarLoja(outroTenant, 'Loja 1')
    const segunda = await criarLoja(outroTenant, 'Loja 2')
    const { email } = await criarUsuario({ tenantId: outroTenant, papel: 'admin' })
    const { accessToken } = await entrar(app, email)

    // Act
    const resposta = await comToken(accessToken).get('/auth/me')

    // Assert
    expect(resposta.body.stores).toEqual([
      { id: primeira, name: 'Loja 1' },
      { id: segunda, name: 'Loja 2' },
    ])
  })
})
