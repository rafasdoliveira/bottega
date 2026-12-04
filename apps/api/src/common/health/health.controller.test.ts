import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { AppModule } from '../../app.module.js'

describe('GET /health', () => {
  let app: INestApplication

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile()
    app = moduleRef.createNestApplication()
    await app.init()
  })

  afterEach(async () => {
    await app.close()
  })

  it('responde 200 com o status ok', async () => {
    // Act
    const resposta = await request(app.getHttpServer()).get('/health')

    // Assert
    expect(resposta.status).toBe(200)
    expect(resposta.body).toEqual({ status: 'ok' })
  })
})
