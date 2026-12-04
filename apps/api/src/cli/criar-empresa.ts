import { parseArgs } from 'node:util'

import { hash } from '@node-rs/argon2'
import { Client } from 'pg'

import { gerarSenhaProvisoria } from '../common/senha/senha.js'

export interface NovaEmpresa {
  empresa: string
  loja: string
  nome: string
  email: string
}

/**
 * Cadastra empresa, loja e o primeiro administrador, com senha provisória de troca obrigatória.
 * Roda como administrador do banco: o tenant ainda não existe para a política de RLS.
 */
export async function criarEmpresa(client: Client, dados: NovaEmpresa) {
  const senhaProvisoria = gerarSenhaProvisoria()
  const passwordHash = await hash(senhaProvisoria)
  await client.query('BEGIN')
  try {
    const tenant = await client.query<{ id: string }>(
      'INSERT INTO tenants (name) VALUES ($1) RETURNING id',
      [dados.empresa],
    )
    const tenantId = tenant.rows[0]!.id
    const loja = await client.query<{ id: string }>(
      'INSERT INTO stores (tenant_id, name) VALUES ($1, $2) RETURNING id',
      [tenantId, dados.loja],
    )
    const storeId = loja.rows[0]!.id
    await client.query('INSERT INTO store_settings (tenant_id, store_id) VALUES ($1, $2)', [
      tenantId,
      storeId,
    ])
    const usuario = await client.query<{ id: string }>(
      `INSERT INTO users (name, email, password_hash, must_change_password)
       VALUES ($1, $2, $3, true) RETURNING id`,
      [dados.nome, dados.email, passwordHash],
    )
    const userId = usuario.rows[0]!.id
    await client.query(
      `INSERT INTO tenant_users (tenant_id, user_id, role) VALUES ($1, $2, 'admin')`,
      [tenantId, userId],
    )
    await client.query('COMMIT')
    return { tenantId, storeId, userId, senhaProvisoria }
  } catch (erro) {
    await client.query('ROLLBACK')
    throw erro
  }
}

async function principal() {
  const { values } = parseArgs({
    options: {
      empresa: { type: 'string' },
      loja: { type: 'string' },
      nome: { type: 'string' },
      email: { type: 'string' },
    },
  })
  const { empresa, loja, nome, email } = values
  const url = process.env.DATABASE_ADMIN_URL
  if (!empresa || !loja || !nome || !email || !url) {
    console.error(
      'Uso: DATABASE_ADMIN_URL=... node dist/cli/criar-empresa.js --empresa <nome> --loja <nome> --nome <administrador> --email <e-mail>',
    )
    process.exit(1)
  }
  const client = new Client({ connectionString: url })
  await client.connect()
  try {
    const { senhaProvisoria } = await criarEmpresa(client, { empresa, loja, nome, email })
    // A senha provisória aparece só aqui, uma vez, para quem rodou o comando entregar à pessoa
    console.log(`Empresa criada. Entre com ${email} e a senha provisória: ${senhaProvisoria}`)
  } finally {
    await client.end()
  }
}

if (require.main === module) {
  principal().catch((erro: unknown) => {
    console.error(erro instanceof Error ? erro.message : erro)
    process.exit(1)
  })
}
