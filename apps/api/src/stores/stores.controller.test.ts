import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { criarApp, entrar } from '../test/app.js'
import { criarLoja, criarTenant, criarUsuario } from '../test/cenario.js'

describe('GET /stores/:id', () => {
  let app: INestApplication
  let tenantA: string
  let lojaA1: string
  let accessToken: string

  beforeAll(async () => {
    app = await criarApp()
    tenantA = await criarTenant('Empresa A')
    lojaA1 = await criarLoja(tenantA, 'Loja A1')
    const { email } = await criarUsuario({ tenantId: tenantA, papel: 'admin' })
    ;({ accessToken } = await entrar(app, email))
  })

  afterAll(async () => {
    await app.close()
  })

  it('devolve a loja do próprio tenant', async () => {
    // Act
    const resposta = await request(app.getHttpServer())
      .get(`/stores/${lojaA1}`)
      .set('Authorization', `Bearer ${accessToken}`)

    // Assert
    expect(resposta.status).toBe(200)
    expect(resposta.body).toEqual({
      id: lojaA1,
      name: 'Loja A1',
      cnpj: null,
      address: null,
      phone: null,
    })
  })

  it('CA-2 · loja de outro tenant responde 404 sem dados da loja', async () => {
    // Arrange
    const tenantB = await criarTenant('Empresa B')
    const lojaB1 = await criarLoja(tenantB, 'Loja B1')

    // Act
    const resposta = await request(app.getHttpServer())
      .get(`/stores/${lojaB1}`)
      .set('Authorization', `Bearer ${accessToken}`)

    // Assert
    expect(resposta.status).toBe(404)
    expect(resposta.body).toEqual({ statusCode: 404, message: 'Loja não encontrada' })
  })
})
