import type { INestApplication, Type } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import request from 'supertest'
import { inject } from 'vitest'

import { AppModule } from '../app.module.js'
import { configurarApp } from '../app.setup.js'
import { API_CONFIG } from '../common/config/config.js'
import { SENHA_PADRAO } from './cenario.js'

export const JWT_SECRET_TESTE = 'segredo-ficticio-so-para-testes'

/** Sobe a API inteira contra o banco de testes; controllers extras servem para testar os guards. */
export async function criarApp(controllersExtras: Type[] = []) {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers: controllersExtras,
  })
    .overrideProvider(API_CONFIG)
    .useValue({ databaseUrl: inject('bancoApiUrl'), jwtSecret: JWT_SECRET_TESTE })
    .compile()
  const app = moduleRef.createNestApplication()
  configurarApp(app)
  await app.init()
  return app
}

export async function entrar(app: INestApplication, email: string) {
  const resposta = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ email, password: SENHA_PADRAO })
  const cookie = resposta.headers['set-cookie']?.[0]?.split(';')[0]
  return { accessToken: resposta.body.accessToken as string, cookie: cookie ?? '' }
}
