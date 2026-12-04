import type { INestApplication } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { JWT_SECRET_TESTE, criarApp } from '../../test/app.js'
import { criarTenant, criarUsuario } from '../../test/cenario.js'

function semAssinatura(conteudo: object) {
  const parte = (valor: object) => Buffer.from(JSON.stringify(valor)).toString('base64url')
  return `${parte({ alg: 'none', typ: 'JWT' })}.${parte(conteudo)}.`
}

describe('token de acesso das rotas das lojas', () => {
  let app: INestApplication
  let tenantId: string
  let userId: string

  beforeAll(async () => {
    app = await criarApp()
    tenantId = await criarTenant()
    ;({ id: userId } = await criarUsuario({ tenantId, papel: 'admin' }))
  })

  afterAll(async () => {
    await app.close()
  })

  it('recusa com 401 o token do painel da plataforma (aud "platform")', async () => {
    // Arrange
    const token = new JwtService({ secret: JWT_SECRET_TESTE }).sign(
      { sub: userId, tid: tenantId },
      { audience: 'platform', expiresIn: '15m' },
    )

    // Act
    const resposta = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)

    // Assert
    expect(resposta.status).toBe(401)
  })

  it('recusa com 401 o token sem assinatura (alg "none")', async () => {
    // Arrange
    const agora = Math.floor(Date.now() / 1000)
    const token = semAssinatura({
      sub: userId,
      tid: tenantId,
      aud: 'store',
      iat: agora,
      exp: agora + 900,
    })

    // Act
    const resposta = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)

    // Assert
    expect(resposta.status).toBe(401)
  })
})
