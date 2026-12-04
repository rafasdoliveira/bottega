import { verify } from '@node-rs/argon2'
import { Client } from 'pg'
import { describe, expect, inject, it } from 'vitest'

import { atendePoliticaDeSenha } from '../common/senha/senha.js'
import { comoAdmin } from '../test/cenario.js'
import { criarEmpresa } from './criar-empresa.js'

async function comCliente<T>(trabalho: (client: Client) => Promise<T>) {
  const client = new Client({ connectionString: inject('bancoAdminUrl') })
  await client.connect()
  try {
    return await trabalho(client)
  } finally {
    await client.end()
  }
}

describe('criarEmpresa', () => {
  it('cadastra empresa, loja com as configurações padrão e administrador com senha provisória', async () => {
    // Act
    const criada = await comCliente((c) =>
      criarEmpresa(c, {
        empresa: 'Empresa Demonstração',
        loja: 'Loja Demonstração',
        nome: 'Pessoa Administradora',
        email: 'demo-admin@exemplo.test',
      }),
    )

    // Assert
    expect(atendePoliticaDeSenha(criada.senhaProvisoria)).toBe(true)
    const gravado = await comoAdmin((c) =>
      c.query(
        `SELECT u.password_hash, u.must_change_password, tu.role, tu.tenant_id, s.store_id
         FROM users u
         JOIN tenant_users tu ON tu.user_id = u.id
         JOIN store_settings s ON s.tenant_id = tu.tenant_id
         WHERE u.id = $1`,
        [criada.userId],
      ),
    )
    expect(gravado.rows[0]).toMatchObject({
      must_change_password: true,
      role: 'admin',
      tenant_id: criada.tenantId,
      store_id: criada.storeId,
    })
    expect(await verify(gravado.rows[0].password_hash, criada.senhaProvisoria)).toBe(true)
  })

  it('e-mail já cadastrado não deixa empresa nem loja pela metade', async () => {
    // Arrange
    const dados = {
      empresa: 'Empresa Repetida',
      loja: 'Loja Repetida',
      nome: 'Pessoa Repetida',
      email: 'repetido-demo@exemplo.test',
    }
    await comCliente((c) => criarEmpresa(c, dados))

    // Act
    const tentativa = comCliente((c) => criarEmpresa(c, { ...dados, empresa: 'Empresa Segunda' }))

    // Assert
    await expect(tentativa).rejects.toThrow()
    const sobras = await comoAdmin((c) =>
      c.query(`SELECT 1 FROM tenants WHERE name = 'Empresa Segunda'`),
    )
    expect(sobras.rowCount).toBe(0)
  })
})
