import type { INestApplication } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { JWT_SECRET_TESTE, criarApp, entrar } from '../test/app.js'
import {
  SENHA_PADRAO,
  criarLoja,
  criarTenant,
  criarUsuario,
  inativarVinculo,
} from '../test/cenario.js'

describe('rotas /auth', () => {
  let app: INestApplication
  let tenantA: string
  let lojaA1: string

  beforeAll(async () => {
    app = await criarApp()
    tenantA = await criarTenant('Empresa A')
    lojaA1 = await criarLoja(tenantA, 'Loja A1')
  })

  afterAll(async () => {
    await app.close()
  })

  describe('POST /auth/login', () => {
    it('devolve o token de acesso e grava o refresh token em cookie httpOnly', async () => {
      // Arrange
      const { email } = await criarUsuario({ tenantId: tenantA, papel: 'admin' })

      // Act
      const resposta = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password: SENHA_PADRAO })

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body.accessToken).toEqual(expect.any(String))
      expect(resposta.headers['set-cookie']?.[0]).toMatch(
        /^refresh_token=.+; Max-Age=604800; Path=\/auth; .*HttpOnly; Secure; SameSite=Strict/,
      )
    })

    it('CA-15 · e-mail inexistente responde 401 com "E-mail ou senha incorretos"', async () => {
      // Act
      const resposta = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'ninguem@exemplo.test', password: SENHA_PADRAO })

      // Assert
      expect(resposta.status).toBe(401)
      expect(resposta.body).toEqual({ statusCode: 401, message: 'E-mail ou senha incorretos' })
    })

    it('CA-15 · senha incorreta responde 401 com a mesma mensagem do e-mail inexistente', async () => {
      // Arrange
      const { email } = await criarUsuario({ tenantId: tenantA, papel: 'admin' })

      // Act
      const resposta = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password: 'Senha@Errada9' })

      // Assert
      expect(resposta.status).toBe(401)
      expect(resposta.body).toEqual({ statusCode: 401, message: 'E-mail ou senha incorretos' })
    })

    it('CA-5 · vínculo inativo com a senha correta responde 401', async () => {
      // Arrange
      const { email } = await criarUsuario({
        tenantId: tenantA,
        papel: 'admin',
        status: 'inactive',
      })

      // Act
      const resposta = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password: SENHA_PADRAO })

      // Assert
      expect(resposta.status).toBe(401)
    })
  })

  describe('GET /auth/me', () => {
    it('CA-1 · operador recebe só a loja do próprio tenant a que está vinculado', async () => {
      // Arrange
      const tenantB = await criarTenant('Empresa B')
      await criarLoja(tenantB, 'Loja B1')
      await criarLoja(tenantA, 'Loja A2')
      const { email } = await criarUsuario({
        tenantId: tenantA,
        papel: 'operator',
        lojas: [lojaA1],
      })
      const { accessToken } = await entrar(app, email)

      // Act
      const resposta = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body.stores).toEqual([{ id: lojaA1, name: 'Loja A1' }])
    })

    it('CA-14 · token de acesso emitido há mais de 15 minutos responde 401', async () => {
      // Arrange
      const { id } = await criarUsuario({ tenantId: tenantA, papel: 'admin' })
      const emitidoEm = Math.floor(Date.now() / 1000) - 16 * 60
      const tokenVencido = new JwtService({ secret: JWT_SECRET_TESTE }).sign(
        { sub: id, tid: tenantA, iat: emitidoEm },
        { audience: 'store', expiresIn: '15m' },
      )

      // Act
      const resposta = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${tokenVencido}`)

      // Assert
      expect(resposta.status).toBe(401)
    })
  })

  describe('POST /auth/refresh', () => {
    it('troca o refresh token por um novo e devolve outro token de acesso', async () => {
      // Arrange
      const { email } = await criarUsuario({ tenantId: tenantA, papel: 'admin' })
      const { cookie } = await entrar(app, email)

      // Act
      const resposta = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Cookie', cookie)

      // Assert
      expect(resposta.status).toBe(200)
      expect(resposta.body.accessToken).toEqual(expect.any(String))
      expect(resposta.headers['set-cookie']?.[0]?.split(';')[0]).not.toBe(cookie)
    })

    it('CA-10 · refresh token de sessão encerrada por logout responde 401', async () => {
      // Arrange
      const { email } = await criarUsuario({ tenantId: tenantA, papel: 'admin' })
      const { cookie } = await entrar(app, email)
      await request(app.getHttpServer()).post('/auth/logout').set('Cookie', cookie)

      // Act
      const resposta = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Cookie', cookie)

      // Assert
      expect(resposta.status).toBe(401)
    })

    it('CA-13 · refresh token já usado responde 401', async () => {
      // Arrange
      const { email } = await criarUsuario({ tenantId: tenantA, papel: 'admin' })
      const { cookie } = await entrar(app, email)
      await request(app.getHttpServer()).post('/auth/refresh').set('Cookie', cookie)

      // Act
      const reuso = await request(app.getHttpServer()).post('/auth/refresh').set('Cookie', cookie)

      // Assert
      expect(reuso.status).toBe(401)
    })

    it('CA-13 · depois do reuso, o token emitido na troca também deixa de valer', async () => {
      // Arrange
      const { email } = await criarUsuario({ tenantId: tenantA, papel: 'admin' })
      const { cookie } = await entrar(app, email)
      const troca = await request(app.getHttpServer()).post('/auth/refresh').set('Cookie', cookie)
      const cookieDaTroca = troca.headers['set-cookie']?.[0]?.split(';')[0] ?? ''
      await request(app.getHttpServer()).post('/auth/refresh').set('Cookie', cookie)

      // Act
      const resposta = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Cookie', cookieDaTroca)

      // Assert
      expect(resposta.status).toBe(401)
    })
  })

  describe('empresa e vínculo fora do ar', () => {
    it('login de usuário de empresa suspensa responde 403 "Você não tem acesso a esta empresa"', async () => {
      // Arrange
      const suspenso = await criarTenant('Empresa Suspensa', 'suspended')
      const { email } = await criarUsuario({ tenantId: suspenso, papel: 'admin' })

      // Act
      const resposta = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password: SENHA_PADRAO })

      // Assert
      expect(resposta.status).toBe(403)
      expect(resposta.body).toEqual({
        statusCode: 403,
        message: 'Você não tem acesso a esta empresa',
      })
    })

    it('refresh de usuário com o vínculo inativado depois do login responde 401', async () => {
      // Arrange
      const { id, email } = await criarUsuario({ tenantId: tenantA, papel: 'admin' })
      const { cookie } = await entrar(app, email)
      await inativarVinculo(id)

      // Act
      const resposta = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Cookie', cookie)

      // Assert
      expect(resposta.status).toBe(401)
    })
  })
})
