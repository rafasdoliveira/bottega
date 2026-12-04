import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { criarApp } from '../../test/app.js'

describe('GET /health', () => {
  let app: INestApplication

  beforeEach(async () => {
    app = await criarApp()
  })

  afterEach(async () => {
    await app.close()
  })

  it('responde 200 com o status ok, sem sessão', async () => {
    // Act
    const resposta = await request(app.getHttpServer()).get('/health')

    // Assert
    expect(resposta.status).toBe(200)
    expect(resposta.body).toEqual({ status: 'ok' })
  })
})
