import { Body, Controller, Get, type INestApplication, Post } from '@nestjs/common'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { criarApp, entrar } from '../../test/app.js'
import { criarLoja, criarTenant, criarUsuario, inativarVinculo } from '../../test/cenario.js'
import { Database } from '../database/database.js'
import { RequerLoja } from './requer-loja.decorator.js'

let gravacoes = 0

/** Rotas só de teste: mostram o escopo que a transação da requisição recebeu. */
@Controller('teste-escopo')
class EscopoController {
  constructor(private readonly db: Database) {}

  @Get()
  @RequerLoja()
  async escopo() {
    const { rows } = await this.db
      .transacao()
      .query<{ loja: string }>(`SELECT current_setting('app.store_id', true) AS loja`)
    return { storeId: rows[0]!.loja }
  }

  @Post()
  gravar(@Body() corpo: Record<string, unknown>) {
    gravacoes += 1
    return { recebido: corpo }
  }
}

describe('contexto de tenant e loja das rotas protegidas', () => {
  let app: INestApplication
  let tenantA: string
  let lojaA1: string
  let lojaA2: string
  let lojaA3: string

  beforeAll(async () => {
    app = await criarApp([EscopoController])
    tenantA = await criarTenant('Empresa A')
    lojaA1 = await criarLoja(tenantA, 'Loja A1')
    lojaA2 = await criarLoja(tenantA, 'Loja A2')
    lojaA3 = await criarLoja(tenantA, 'Loja A3')
  })

  afterAll(async () => {
    await app.close()
  })

  it('CA-3 · token válido de vínculo inativado depois responde 403 com a mensagem da empresa', async () => {
    // Arrange
    const { id, email } = await criarUsuario({ tenantId: tenantA, papel: 'admin' })
    const { accessToken } = await entrar(app, email)
    await inativarVinculo(id)

    // Act
    const resposta = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)

    // Assert
    expect(resposta.status).toBe(403)
    expect(resposta.body).toEqual({
      statusCode: 403,
      message: 'Você não tem acesso a esta empresa',
    })
  })

  it('CA-4 · a transação usa só a loja selecionada em X-Store-Id', async () => {
    // Arrange
    const { email } = await criarUsuario({
      tenantId: tenantA,
      papel: 'operator',
      lojas: [lojaA1, lojaA2],
    })
    const { accessToken } = await entrar(app, email)

    // Act
    const resposta = await request(app.getHttpServer())
      .get('/teste-escopo')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-Store-Id', lojaA2)

    // Assert
    expect(resposta.status).toBe(200)
    expect(resposta.body).toEqual({ storeId: lojaA2 })
  })

  it('CA-4 · X-Store-Id de loja não vinculada ao operador responde 403', async () => {
    // Arrange
    const { email } = await criarUsuario({
      tenantId: tenantA,
      papel: 'operator',
      lojas: [lojaA1, lojaA2],
    })
    const { accessToken } = await entrar(app, email)

    // Act
    const resposta = await request(app.getHttpServer())
      .get('/teste-escopo')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-Store-Id', lojaA3)

    // Assert
    expect(resposta.status).toBe(403)
  })

  it('CA-7 · tenant_id de outro tenant no corpo da gravação responde 403 e não chega à rota', async () => {
    // Arrange
    const tenantB = await criarTenant('Empresa B')
    const { email } = await criarUsuario({ tenantId: tenantA, papel: 'admin' })
    const { accessToken } = await entrar(app, email)

    // Act
    const resposta = await request(app.getHttpServer())
      .post('/teste-escopo')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ tenant_id: tenantB, name: 'Qualquer' })

    // Assert
    expect(resposta.status).toBe(403)
    expect(gravacoes).toBe(0)
  })

  it('CA-8 · rota protegida sem token de acesso responde 401', async () => {
    // Act
    const resposta = await request(app.getHttpServer()).get('/auth/me')

    // Assert
    expect(resposta.status).toBe(401)
  })

  it('tenant_id de outro tenant na query string responde 403', async () => {
    // Arrange
    const tenantB = await criarTenant('Empresa B')
    const { email } = await criarUsuario({ tenantId: tenantA, papel: 'admin' })
    const { accessToken } = await entrar(app, email)

    // Act
    const resposta = await request(app.getHttpServer())
      .post(`/teste-escopo?tenant_id=${tenantB}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Qualquer' })

    // Assert
    expect(resposta.status).toBe(403)
  })

  it('rota que trabalha numa loja, sem X-Store-Id, responde 400 "Selecione uma loja"', async () => {
    // Arrange
    const { email } = await criarUsuario({ tenantId: tenantA, papel: 'admin' })
    const { accessToken } = await entrar(app, email)

    // Act
    const resposta = await request(app.getHttpServer())
      .get('/teste-escopo')
      .set('Authorization', `Bearer ${accessToken}`)

    // Assert
    expect(resposta.status).toBe(400)
    expect(resposta.body).toEqual({ statusCode: 400, message: 'Selecione uma loja' })
  })
})
