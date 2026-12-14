import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { criarApp, entrar } from '../test/app.js'
import { comoAdmin, criarCategoria, criarLoja, criarTenant, criarUsuario } from '../test/cenario.js'

async function categoriasDo(tenantId: string) {
  return comoAdmin(async (c) => {
    const { rows } = await c.query<{ name: string }>(
      'SELECT name FROM categories WHERE tenant_id = $1 ORDER BY name',
      [tenantId],
    )
    return rows.map((linha) => linha.name)
  })
}

describe('categorias (SPEC-002)', () => {
  let app: INestApplication

  beforeAll(async () => {
    app = await criarApp()
  })

  afterAll(async () => {
    await app.close()
  })

  async function empresa() {
    const tenantId = await criarTenant()
    const loja = await criarLoja(tenantId)
    const admin = (await entrar(app, (await criarUsuario({ tenantId, papel: 'admin' })).email))
      .accessToken
    const operador = (
      await entrar(app, (await criarUsuario({ tenantId, papel: 'operator', lojas: [loja] })).email)
    ).accessToken
    return { tenantId, admin, operador }
  }

  function como(token: string) {
    const servidor = app.getHttpServer()
    return {
      get: (url: string) => request(servidor).get(url).set('Authorization', `Bearer ${token}`),
      post: (url: string) => request(servidor).post(url).set('Authorization', `Bearer ${token}`),
      patch: (url: string) => request(servidor).patch(url).set('Authorization', `Bearer ${token}`),
    }
  }

  it('administrador cadastra categoria e recebe 201', async () => {
    // Arrange
    const { tenantId, admin } = await empresa()

    // Act
    const resposta = await como(admin).post('/categories').send({ name: 'Mercearia' })

    // Assert
    expect(resposta.status).toBe(201)
    expect(resposta.body).toMatchObject({ name: 'Mercearia' })
    expect(await categoriasDo(tenantId)).toEqual(['Mercearia'])
  })

  it('CA-10 · nome repetido sem diferenciar maiúsculas responde 409 e nada é gravado', async () => {
    // Arrange
    const { tenantId, admin } = await empresa()
    await criarCategoria(tenantId, 'Bebidas')

    // Act
    const resposta = await como(admin).post('/categories').send({ name: 'bebidas' })

    // Assert
    expect(resposta.status).toBe(409)
    expect(resposta.body.message).toBe('Já existe uma categoria com este nome')
    expect(await categoriasDo(tenantId)).toEqual(['Bebidas'])
  })

  it('CA-10 · renomear para um nome já usado responde 409', async () => {
    // Arrange
    const { tenantId, admin } = await empresa()
    await criarCategoria(tenantId, 'Bebidas')
    const outra = await criarCategoria(tenantId, 'Doces')

    // Act
    const resposta = await como(admin).patch(`/categories/${outra}`).send({ name: 'BEBIDAS' })

    // Assert
    expect(resposta.status).toBe(409)
    expect(resposta.body.message).toBe('Já existe uma categoria com este nome')
  })

  it('o mesmo nome em outro tenant é aceito', async () => {
    // Arrange
    await criarCategoria(await criarTenant('Vizinha'), 'Bebidas')
    const { admin } = await empresa()

    // Act
    const resposta = await como(admin).post('/categories').send({ name: 'Bebidas' })

    // Assert
    expect(resposta.status).toBe(201)
  })

  it('lista só as categorias do tenant, em ordem alfabética, também para o operador', async () => {
    // Arrange
    const { tenantId, operador } = await empresa()
    await criarCategoria(tenantId, 'Limpeza')
    await criarCategoria(tenantId, 'Bebidas')
    await criarCategoria(await criarTenant('Vizinha'), 'Alheia')

    // Act
    const resposta = await como(operador).get('/categories')

    // Assert
    expect(resposta.body.map((c: { name: string }) => c.name)).toEqual(['Bebidas', 'Limpeza'])
  })

  it('operador recebe 403 ao cadastrar categoria e nada é gravado', async () => {
    // Arrange
    const { tenantId, operador } = await empresa()

    // Act
    const resposta = await como(operador).post('/categories').send({ name: 'Proibida' })

    // Assert
    expect(resposta.status).toBe(403)
    expect(await categoriasDo(tenantId)).toEqual([])
  })

  it('nome em branco responde 400 com o campo', async () => {
    // Arrange
    const { admin } = await empresa()

    // Act
    const resposta = await como(admin).post('/categories').send({ name: '   ' })

    // Assert
    expect(resposta.status).toBe(400)
    expect(resposta.body.fields).toEqual({ name: 'Informe o nome da categoria' })
  })

  it('renomear categoria de outro tenant responde 404', async () => {
    // Arrange
    const alheia = await criarCategoria(await criarTenant('Vizinha'), 'Dela')
    const { admin } = await empresa()

    // Act
    const resposta = await como(admin).patch(`/categories/${alheia}`).send({ name: 'Minha' })

    // Assert
    expect(resposta.status).toBe(404)
    expect(resposta.body.message).toBe('Categoria não encontrada')
  })
})
