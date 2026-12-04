import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { criarApp, entrar } from '../test/app.js'
import { verify } from '@node-rs/argon2'

import { SENHA_PADRAO, comoAdmin, criarLoja, criarTenant, criarUsuario } from '../test/cenario.js'

describe('senha provisória e troca de senha (SPEC-008)', () => {
  let app: INestApplication
  let tenantId: string

  beforeAll(async () => {
    app = await criarApp()
    tenantId = await criarTenant()
    await criarLoja(tenantId)
  })

  afterAll(async () => {
    await app.close()
  })

  it('CA-12 · o login com senha provisória avisa que a troca é obrigatória', async () => {
    // Arrange
    const { email } = await criarUsuario({ tenantId, papel: 'admin', senhaProvisoria: true })

    // Act
    const resposta = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: SENHA_PADRAO })

    // Assert
    expect(resposta.status).toBe(200)
    expect(resposta.body.mustChangePassword).toBe(true)
  })

  it('CA-12 · com a senha provisória, rota protegida diferente da troca responde 403', async () => {
    // Arrange
    const { email } = await criarUsuario({ tenantId, papel: 'admin', senhaProvisoria: true })
    const { accessToken } = await entrar(app, email)

    // Act
    const resposta = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)

    // Assert
    expect(resposta.status).toBe(403)
    expect(resposta.body.message).toBe('Troque a senha provisória para continuar')
  })

  it('CA-12 · depois da troca, as rotas protegidas voltam a responder', async () => {
    // Arrange
    const { email } = await criarUsuario({ tenantId, papel: 'admin', senhaProvisoria: true })
    const { accessToken } = await entrar(app, email)
    await request(app.getHttpServer())
      .post('/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ currentPassword: SENHA_PADRAO, newPassword: 'NovaSenha@2026' })

    // Act
    const resposta = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)

    // Assert
    expect(resposta.status).toBe(200)
    expect(resposta.body.user.mustChangePassword).toBe(false)
  })

  it('CA-13 · nova senha fora da política responde 400 com a mensagem da política', async () => {
    // Arrange
    const { email } = await criarUsuario({ tenantId, papel: 'admin', senhaProvisoria: true })
    const { accessToken } = await entrar(app, email)

    // Act
    const resposta = await request(app.getHttpServer())
      .post('/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ currentPassword: SENHA_PADRAO, newPassword: 'semmaiuscula@1' })

    // Assert
    expect(resposta.status).toBe(400)
    expect(resposta.body.fields).toEqual({
      newPassword:
        'A senha deve ter no mínimo 8 caracteres, com letras maiúsculas, minúsculas e um caractere especial',
    })
  })

  it('senha atual errada responde 422 e a senha não muda', async () => {
    // Arrange
    const { id, email } = await criarUsuario({ tenantId, papel: 'admin' })
    const { accessToken } = await entrar(app, email)

    // Act
    const resposta = await request(app.getHttpServer())
      .post('/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ currentPassword: 'Errada@123', newPassword: 'NovaSenha@2026' })

    // Assert
    expect(resposta.status).toBe(422)
    expect(resposta.body.message).toBe('A senha atual não confere')
    const gravado = await comoAdmin((c) =>
      c.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [id]),
    )
    expect(await verify(gravado.rows[0]!.password_hash, SENHA_PADRAO)).toBe(true)
  })
})
