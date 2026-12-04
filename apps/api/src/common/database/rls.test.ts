import { Client } from 'pg'
import { afterEach, beforeEach, describe, expect, inject, it } from 'vitest'

import { criarLoja, criarTenant } from '../../test/cenario.js'

describe('RLS da tabela stores, com o papel da API', () => {
  let client: Client
  let tenantA: string
  let tenantB: string

  beforeEach(async () => {
    tenantA = await criarTenant('Empresa A')
    tenantB = await criarTenant('Empresa B')
    await criarLoja(tenantA, 'Loja A1')
    await criarLoja(tenantB, 'Loja B1')
    client = new Client({ connectionString: inject('bancoApiUrl') })
    await client.connect()
    await client.query('BEGIN')
  })

  afterEach(async () => {
    await client.query('ROLLBACK')
    await client.end()
  })

  it('CA-11 · consulta sem filtro devolve só as lojas do tenant da transação', async () => {
    // Arrange
    await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [tenantA])

    // Act
    const { rows } = await client.query<{ tenant_id: string }>('SELECT * FROM stores')

    // Assert
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((loja) => loja.tenant_id === tenantA)).toBe(true)
  })

  it('CA-12 · sem app.tenant_id definido, a consulta devolve zero linhas', async () => {
    // Act
    const { rows } = await client.query('SELECT * FROM stores')

    // Assert
    expect(rows).toHaveLength(0)
  })

  it('o papel da API não lê o hash da senha dos usuários', async () => {
    // Act
    const consulta = client.query('SELECT password_hash FROM users')

    // Assert
    await expect(consulta).rejects.toThrow(/permission denied/)
  })
})
