import { Global, Module } from '@nestjs/common'

export interface ApiConfig {
  databaseUrl: string
  jwtSecret: string
}

export const API_CONFIG = Symbol('API_CONFIG')

function obrigatoria(env: NodeJS.ProcessEnv, nome: string) {
  const valor = env[nome]
  if (!valor) throw new Error(`Variável de ambiente ${nome} não definida (ver .env.example)`)
  return valor
}

export function lerConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  return {
    databaseUrl: obrigatoria(env, 'DATABASE_URL'),
    jwtSecret: obrigatoria(env, 'JWT_SECRET'),
  }
}

@Global()
@Module({
  providers: [{ provide: API_CONFIG, useFactory: () => lerConfig() }],
  exports: [API_CONFIG],
})
export class ConfigModule {}
