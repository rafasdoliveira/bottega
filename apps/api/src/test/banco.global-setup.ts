import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { Client } from 'pg'
import type { TestProject } from 'vitest/node'

const ADMIN_URL_PADRAO = 'postgres://bottega_teste:bottega_teste@127.0.0.1:55432/postgres'
const BANCO = 'bottega_teste'
const USUARIO_API = 'bottega_api_teste'
const PASTA_SCRIPTS = join(__dirname, '../../../../database')

function trocarBanco(url: string, banco: string) {
  const u = new URL(url)
  u.pathname = `/${banco}`
  return u.toString()
}

async function conectar(url: string) {
  const client = new Client({ connectionString: url })
  try {
    await client.connect()
  } catch (erro) {
    throw new Error(
      'Banco de testes fora do ar. Suba com: docker compose -f docker-compose.test.yml -p bottega-teste up -d',
      { cause: erro },
    )
  }
  return client
}

export default async function setup(project: TestProject) {
  const adminUrl = process.env.TEST_DATABASE_ADMIN_URL ?? ADMIN_URL_PADRAO

  const servidor = await conectar(adminUrl)
  await servidor.query(`DROP DATABASE IF EXISTS ${BANCO} WITH (FORCE)`)
  await servidor.query(`CREATE DATABASE ${BANCO}`)
  await servidor.end()

  const bancoAdminUrl = trocarBanco(adminUrl, BANCO)
  const banco = await conectar(bancoAdminUrl)
  const scripts = readdirSync(PASTA_SCRIPTS)
    .filter((arquivo) => /^\d{3}-.+\.sql$/.test(arquivo))
    .sort()
  for (const script of scripts) {
    await banco.query(readFileSync(join(PASTA_SCRIPTS, script), 'utf8'))
  }
  await banco.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${USUARIO_API}') THEN
        CREATE ROLE ${USUARIO_API} LOGIN PASSWORD '${USUARIO_API}';
      END IF;
    END
    $$;
    GRANT bottega_api TO ${USUARIO_API};
  `)
  await banco.end()

  const apiUrl = new URL(bancoAdminUrl)
  apiUrl.username = USUARIO_API
  apiUrl.password = USUARIO_API
  project.provide('bancoAdminUrl', bancoAdminUrl)
  project.provide('bancoApiUrl', apiUrl.toString())
}

declare module 'vitest' {
  export interface ProvidedContext {
    bancoAdminUrl: string
    bancoApiUrl: string
  }
}
