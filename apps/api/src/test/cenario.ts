import { randomUUID } from 'node:crypto'

import { hash } from '@node-rs/argon2'
import { Client } from 'pg'
import { inject, vi } from 'vitest'

export const SENHA_PADRAO = 'Senha@Teste1'

let hashDaSenhaPadrao: Promise<string> | undefined

/** Grava dados de teste como administrador do banco, que não passa pela RLS. */
export async function comoAdmin<T>(trabalho: (client: Client) => Promise<T>) {
  const client = new Client({ connectionString: inject('bancoAdminUrl') })
  await client.connect()
  try {
    return await trabalho(client)
  } finally {
    await client.end()
  }
}

export async function criarTenant(nome = 'Empresa Fictícia', status = 'active') {
  return comoAdmin(async (c) => {
    const { rows } = await c.query<{ id: string }>(
      'INSERT INTO tenants (name, status) VALUES ($1, $2) RETURNING id',
      [nome, status],
    )
    return rows[0]!.id
  })
}

export async function criarLoja(tenantId: string, nome = 'Loja Fictícia') {
  return comoAdmin(async (c) => {
    const { rows } = await c.query<{ id: string }>(
      'INSERT INTO stores (tenant_id, name) VALUES ($1, $2) RETURNING id',
      [tenantId, nome],
    )
    const id = rows[0]!.id
    await c.query('INSERT INTO store_settings (tenant_id, store_id) VALUES ($1, $2)', [
      tenantId,
      id,
    ])
    return id
  })
}

interface NovoUsuario {
  tenantId: string
  papel: 'admin' | 'operator'
  lojas?: string[]
  status?: 'active' | 'inactive'
  senhaProvisoria?: boolean
}

export async function criarUsuario({
  tenantId,
  papel,
  lojas = [],
  status = 'active',
  senhaProvisoria = false,
}: NovoUsuario) {
  hashDaSenhaPadrao ??= hash(SENHA_PADRAO)
  const passwordHash = await hashDaSenhaPadrao
  const email = `usuario-${randomUUID()}@exemplo.test`
  return comoAdmin(async (c) => {
    const { rows } = await c.query<{ id: string }>(
      `INSERT INTO users (name, email, password_hash, must_change_password)
       VALUES ('Pessoa Fictícia', $1, $2, $3) RETURNING id`,
      [email, passwordHash, senhaProvisoria],
    )
    const id = rows[0]!.id
    await c.query(
      'INSERT INTO tenant_users (tenant_id, user_id, role, status) VALUES ($1, $2, $3, $4)',
      [tenantId, id, papel, status],
    )
    for (const loja of lojas) {
      await c.query('INSERT INTO store_users (tenant_id, store_id, user_id) VALUES ($1, $2, $3)', [
        tenantId,
        loja,
        id,
      ])
    }
    return { id, email }
  })
}

export async function inativarVinculo(userId: string) {
  await comoAdmin((c) =>
    c.query(`UPDATE tenant_users SET status = 'inactive' WHERE user_id = $1`, [userId]),
  )
}

interface NovoProduto {
  tenantId: string
  nome?: string
  sku?: string
  barcode?: string | null
  unidade?: 'un' | 'kg' | 'L' | 'm'
  preco?: number
  status?: 'active' | 'inactive'
  categoriaId?: string | null
}

export async function criarProduto({
  tenantId,
  nome = 'Produto Fictício',
  sku = `SKU-${randomUUID().slice(0, 8)}`,
  barcode = null,
  unidade = 'un',
  preco = 1000,
  status = 'active',
  categoriaId = null,
}: NovoProduto) {
  return comoAdmin(async (c) => {
    const { rows } = await c.query<{ id: string }>(
      `INSERT INTO products (tenant_id, name, sku, barcode, unit, sale_price, status, category_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [tenantId, nome, sku, barcode, unidade, preco, status, categoriaId],
    )
    return rows[0]!.id
  })
}

export async function criarCategoria(tenantId: string, nome = 'Categoria Fictícia') {
  return comoAdmin(async (c) => {
    const { rows } = await c.query<{ id: string }>(
      'INSERT INTO categories (tenant_id, name) VALUES ($1, $2) RETURNING id',
      [tenantId, nome],
    )
    return rows[0]!.id
  })
}

/** Saldo em milésimos da unidade e custo médio em centésimos de centavo (ADR-009). */
export async function definirSaldo(
  tenantId: string,
  storeId: string,
  productId: string,
  milesimos: number,
  custoMedio = 0,
) {
  await comoAdmin((c) =>
    c.query(
      `INSERT INTO product_stocks (tenant_id, store_id, product_id, current_stock, average_cost)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (store_id, product_id)
       DO UPDATE SET current_stock = excluded.current_stock, average_cost = excluded.average_cost`,
      [tenantId, storeId, productId, milesimos, custoMedio],
    ),
  )
}

/** Estoque mínimo em milésimos da unidade (ADR-009). */
export async function definirEstoqueMinimo(
  tenantId: string,
  storeId: string,
  productId: string,
  milesimos: number,
) {
  await comoAdmin((c) =>
    c.query(
      `INSERT INTO product_stocks (tenant_id, store_id, product_id, min_stock)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (store_id, product_id) DO UPDATE SET min_stock = excluded.min_stock`,
      [tenantId, storeId, productId, milesimos],
    ),
  )
}

/** Espera alguma transação ficar presa numa trava da conexão informada. */
export async function esperarTravaNoBanco(client: Client) {
  await vi.waitFor(
    async () => {
      const { rowCount } = await client.query(
        // pg_locks, e não pg_stat_activity, que fica congelado na primeira leitura da transação
        'SELECT 1 FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY (pg_blocking_pids(pid))',
      )
      if (!rowCount) throw new Error('Nenhuma transação esperando a trava')
    },
    { timeout: 3000 },
  )
}

export async function permitirEstoqueNegativo(storeId: string) {
  await comoAdmin((c) =>
    c.query('UPDATE store_settings SET allow_negative_stock = true WHERE store_id = $1', [storeId]),
  )
}
