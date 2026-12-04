import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { atendePoliticaDeSenha } from '../common/senha/senha.js'
import { criarApp, entrar } from '../test/app.js'
import { comoAdmin, criarLoja, criarTenant, criarUsuario } from '../test/cenario.js'

describe('usuários do tenant (SPEC-008)', () => {
  let app: INestApplication
  let tenantId: string
  let loja: string
  let admin: string
  let operador: string

  beforeAll(async () => {
    app = await criarApp()
    tenantId = await criarTenant()
    loja = await criarLoja(tenantId)
    admin = (await entrar(app, (await criarUsuario({ tenantId, papel: 'admin' })).email))
      .accessToken
    operador = (
      await entrar(app, (await criarUsuario({ tenantId, papel: 'operator', lojas: [loja] })).email)
    ).accessToken
  })

  afterAll(async () => {
    await app.close()
  })

  function como(token: string) {
    const servidor = app.getHttpServer()
    return {
      get: (url: string) => request(servidor).get(url).set('Authorization', `Bearer ${token}`),
      post: (url: string) => request(servidor).post(url).set('Authorization', `Bearer ${token}`),
      patch: (url: string) => request(servidor).patch(url).set('Authorization', `Bearer ${token}`),
    }
  }

  describe('POST /users', () => {
    it('CA-10 · administrador cadastra usuário e recebe 201 com senha provisória dentro da política', async () => {
      // Act
      const resposta = await como(admin)
        .post('/users')
        .send({
          name: 'Operadora Nova',
          email: 'operadora.nova@exemplo.test',
          role: 'operator',
          storeIds: [loja],
        })

      // Assert
      expect(resposta.status).toBe(201)
      expect(atendePoliticaDeSenha(resposta.body.temporaryPassword)).toBe(true)
      expect(resposta.body).toMatchObject({
        role: 'operator',
        status: 'active',
        stores: [{ id: loja }],
      })
    })

    it('CA-11 · o banco guarda só o hash, diferente da senha provisória', async () => {
      // Act
      const resposta = await como(admin)
        .post('/users')
        .send({ name: 'Pessoa do Hash', email: 'hash@exemplo.test', role: 'admin' })

      // Assert
      const gravado = await comoAdmin((c) =>
        c.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [
          resposta.body.id,
        ]),
      )
      expect(gravado.rows[0]!.password_hash).toMatch(/^\$argon2id\$/)
      expect(gravado.rows[0]!.password_hash).not.toContain(resposta.body.temporaryPassword)
    })

    it('e-mail que já existe na plataforma responde 409', async () => {
      // Arrange
      const { email } = await criarUsuario({
        tenantId: await criarTenant('Outra Empresa'),
        papel: 'admin',
      })

      // Act
      const resposta = await como(admin)
        .post('/users')
        .send({ name: 'Repetida', email, role: 'operator' })

      // Assert
      expect(resposta.status).toBe(409)
      expect(resposta.body.message).toBe('Já existe um usuário com este e-mail')
    })

    it('CA-14 · operador recebe 403 ao cadastrar usuário', async () => {
      // Act
      const resposta = await como(operador)
        .post('/users')
        .send({ name: 'Não Deve', email: 'nao.deve@exemplo.test', role: 'operator' })

      // Assert
      expect(resposta.status).toBe(403)
    })
  })

  describe('GET /users', () => {
    it('CA-11 · a listagem não traz a senha provisória nem o hash', async () => {
      // Arrange
      const criado = await como(admin)
        .post('/users')
        .send({ name: 'Pessoa Listada', email: 'listada@exemplo.test', role: 'operator' })

      // Act
      const resposta = await como(admin).get('/users')

      // Assert
      const texto = JSON.stringify(resposta.body)
      expect(texto).not.toContain(criado.body.temporaryPassword)
      expect(texto).not.toContain('argon2')
      expect(Object.keys(resposta.body[0]).sort()).toEqual([
        'email',
        'id',
        'name',
        'role',
        'status',
        'stores',
      ])
    })
  })

  describe('POST /users/:id/reset-password', () => {
    it('CA-14 · operador recebe 403 ao gerar nova senha provisória', async () => {
      // Arrange
      const { id } = await criarUsuario({ tenantId, papel: 'operator' })

      // Act
      const resposta = await como(operador).post(`/users/${id}/reset-password`)

      // Assert
      expect(resposta.status).toBe(403)
    })

    it('administrador gera nova senha provisória e a troca volta a ser obrigatória', async () => {
      // Arrange
      const { id } = await criarUsuario({ tenantId, papel: 'operator' })

      // Act
      const resposta = await como(admin).post(`/users/${id}/reset-password`)

      // Assert
      expect(resposta.status).toBe(200)
      expect(atendePoliticaDeSenha(resposta.body.temporaryPassword)).toBe(true)
      const gravado = await comoAdmin((c) =>
        c.query('SELECT must_change_password FROM users WHERE id = $1', [id]),
      )
      expect(gravado.rows[0]).toEqual({ must_change_password: true })
    })
  })

  describe('PATCH /users/:id', () => {
    it('CA-16 · único administrador ativo não inativa a si mesmo, recebe 422 e nada é gravado', async () => {
      // Arrange
      const sozinho = await criarTenant('Empresa de Um Administrador')
      const { id, email } = await criarUsuario({ tenantId: sozinho, papel: 'admin' })
      const { accessToken } = await entrar(app, email)

      // Act
      const resposta = await como(accessToken).patch(`/users/${id}`).send({ status: 'inactive' })

      // Assert
      expect(resposta.status).toBe(422)
      expect(resposta.body.message).toBe('A empresa precisa de pelo menos um administrador ativo')
      const vinculo = await comoAdmin((c) =>
        c.query('SELECT status FROM tenant_users WHERE user_id = $1', [id]),
      )
      expect(vinculo.rows[0]).toEqual({ status: 'active' })
    })

    it('CA-16 · único administrador ativo não troca o próprio papel para operador e recebe 422', async () => {
      // Arrange
      const sozinho = await criarTenant('Outra Empresa de Um Administrador')
      const { id, email } = await criarUsuario({ tenantId: sozinho, papel: 'admin' })
      const { accessToken } = await entrar(app, email)

      // Act
      const resposta = await como(accessToken).patch(`/users/${id}`).send({ role: 'operator' })

      // Assert
      expect(resposta.status).toBe(422)
      expect(resposta.body.message).toBe('A empresa precisa de pelo menos um administrador ativo')
      const vinculo = await comoAdmin((c) =>
        c.query('SELECT role FROM tenant_users WHERE user_id = $1', [id]),
      )
      expect(vinculo.rows[0]).toEqual({ role: 'admin' })
    })

    it('administrador não inativa a si mesmo mesmo havendo outro administrador e recebe 422', async () => {
      // Arrange
      const empresa = await criarTenant('Empresa de Dois Administradores')
      await criarUsuario({ tenantId: empresa, papel: 'admin' })
      const { id, email } = await criarUsuario({ tenantId: empresa, papel: 'admin' })
      const { accessToken } = await entrar(app, email)

      // Act
      const resposta = await como(accessToken).patch(`/users/${id}`).send({ status: 'inactive' })

      // Assert
      expect(resposta.status).toBe(422)
      expect(resposta.body.message).toBe('Você não pode inativar nem rebaixar a si mesmo')
    })

    it('administrador inativa outro usuário e as sessões dele são encerradas', async () => {
      // Arrange
      const { id, email } = await criarUsuario({ tenantId, papel: 'operator', lojas: [loja] })
      await entrar(app, email)

      // Act
      const resposta = await como(admin).patch(`/users/${id}`).send({ status: 'inactive' })

      // Assert
      expect(resposta.body.status).toBe('inactive')
      const ativas = await comoAdmin((c) =>
        c.query('SELECT 1 FROM refresh_tokens WHERE user_id = $1 AND revoked_at IS NULL', [id]),
      )
      expect(ativas.rowCount).toBe(0)
    })

    it('CA-5 · usuário que passa a operador recebe 403 nas rotas de administrador', async () => {
      // Arrange
      const { id, email } = await criarUsuario({ tenantId, papel: 'admin' })
      const { accessToken } = await entrar(app, email)
      await como(admin)
        .patch(`/users/${id}`)
        .send({ role: 'operator', storeIds: [loja] })

      // Act
      const resposta = await como(accessToken).get('/users')

      // Assert
      expect(resposta.status).toBe(403)
    })
  })

  describe('usuários e lojas de outro tenant', () => {
    it('alterar usuário de outro tenant responde 404 e nada é gravado', async () => {
      // Arrange
      const { id } = await criarUsuario({
        tenantId: await criarTenant('Empresa Vizinha'),
        papel: 'admin',
      })

      // Act
      const resposta = await como(admin).patch(`/users/${id}`).send({ status: 'inactive' })

      // Assert
      expect(resposta.status).toBe(404)
      const vinculo = await comoAdmin((c) =>
        c.query('SELECT status FROM tenant_users WHERE user_id = $1', [id]),
      )
      expect(vinculo.rows[0]).toEqual({ status: 'active' })
    })

    it('gerar senha de usuário de outro tenant responde 404', async () => {
      // Arrange
      const { id } = await criarUsuario({
        tenantId: await criarTenant('Outra Vizinha'),
        papel: 'admin',
      })

      // Act
      const resposta = await como(admin).post(`/users/${id}/reset-password`)

      // Assert
      expect(resposta.status).toBe(404)
    })

    it('cadastrar usuário com loja de outro tenant responde 400 no campo storeIds e nada é gravado', async () => {
      // Arrange
      const alheia = await criarLoja(await criarTenant('Terceira Vizinha'))

      // Act
      const resposta = await como(admin)
        .post('/users')
        .send({
          name: 'Intrusa',
          email: 'intrusa@exemplo.test',
          role: 'operator',
          storeIds: [alheia],
        })

      // Assert
      expect(resposta.status).toBe(400)
      expect(resposta.body.fields).toEqual({ storeIds: 'Escolha lojas válidas' })
      const gravado = await comoAdmin((c) =>
        c.query('SELECT 1 FROM users WHERE email = $1', ['intrusa@exemplo.test']),
      )
      expect(gravado.rowCount).toBe(0)
    })
  })
})
