import 'reflect-metadata'

import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

import { NestFactory } from '@nestjs/core'

import { AppModule } from './app.module.js'
import { configurarApp } from './app.setup.js'

// Em desenvolvimento, lê o .env da raiz do repositório; em produção, as variáveis vêm do ambiente
const arquivoEnv = resolve(__dirname, '../../../.env')
if (existsSync(arquivoEnv)) process.loadEnvFile(arquivoEnv)

async function bootstrap() {
  const app = await NestFactory.create(AppModule)
  app.enableShutdownHooks()
  configurarApp(app)
  await app.listen(Number(process.env.API_PORT || 3000))
}

void bootstrap()
