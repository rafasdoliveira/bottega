import { randomUUID } from 'node:crypto'

import { Injectable } from '@nestjs/common'

import type { Papel } from '../common/auth/sessao.js'
import { Database } from '../common/database/database.js'

export interface Usuario {
  id: string
  name: string
  email: string
  role: Papel
  status: 'active' | 'inactive'
  stores: { id: string; name: string }[]
}

interface NovoUsuario {
  tenantId: string
  name: string
  email: string
  passwordHash: string
  role: Papel
  storeIds: string[]
}

const CONSULTA_USUARIOS = `
  SELECT u.id, u.name, u.email, tu.role, tu.status,
    coalesce(
      json_agg(json_build_object('id', s.id, 'name', s.name) ORDER BY s.name)
        FILTER (WHERE s.id IS NOT NULL),
      '[]'
    ) AS stores
  FROM tenant_users tu
  JOIN users u ON u.id = tu.user_id
  LEFT JOIN store_users su ON su.user_id = tu.user_id
  LEFT JOIN stores s ON s.id = su.store_id`

@Injectable()
export class UsersRepository {
  constructor(private readonly db: Database) {}

  async listar() {
    const { rows } = await this.db
      .transacao()
      .query<Usuario>(`${CONSULTA_USUARIOS} GROUP BY u.id, tu.role, tu.status ORDER BY u.name`)
    return rows
  }

  async buscar(id: string) {
    const { rows } = await this.db
      .transacao()
      .query<Usuario>(`${CONSULTA_USUARIOS} WHERE u.id = $1 GROUP BY u.id, tu.role, tu.status`, [
        id,
      ])
    return rows[0]
  }

  async lojasDoTenant(storeIds: string[]) {
    const { rows } = await this.db
      .transacao()
      .query<{ id: string }>('SELECT id FROM stores WHERE id = ANY($1)', [storeIds])
    return rows.map((linha) => linha.id)
  }

  async criar(novo: NovoUsuario) {
    const client = this.db.transacao()
    // O id nasce aqui: sem vínculo ainda, a linha nova não passa pela política de leitura de users
    const id = randomUUID()
    await client.query(
      `INSERT INTO users (id, name, email, password_hash, must_change_password)
       VALUES ($1, $2, $3, $4, true)`,
      [id, novo.name, novo.email, novo.passwordHash],
    )
    await client.query('INSERT INTO tenant_users (tenant_id, user_id, role) VALUES ($1, $2, $3)', [
      novo.tenantId,
      id,
      novo.role,
    ])
    await this.vincularLojas(novo.tenantId, id, novo.storeIds)
    return id
  }

  async vincularLojas(tenantId: string, userId: string, storeIds: string[]) {
    const client = this.db.transacao()
    await client.query('DELETE FROM store_users WHERE user_id = $1', [userId])
    for (const storeId of storeIds) {
      await client.query(
        'INSERT INTO store_users (tenant_id, store_id, user_id) VALUES ($1, $2, $3)',
        [tenantId, storeId, userId],
      )
    }
  }

  async alterarVinculo(userId: string, mudancas: { role?: Papel; status?: string }) {
    await this.db.transacao().query(
      `UPDATE tenant_users SET role = coalesce($2, role), status = coalesce($3, status)
         WHERE user_id = $1`,
      [userId, mudancas.role ?? null, mudancas.status ?? null],
    )
  }

  async administradoresAtivos() {
    // Trava os vínculos de administrador: duas alterações simultâneas não deixam o tenant sem nenhum
    const { rows } = await this.db
      .transacao()
      .query<{ user_id: string }>(
        `SELECT user_id FROM tenant_users WHERE role = 'admin' AND status = 'active' FOR UPDATE`,
      )
    return rows.map((linha) => linha.user_id)
  }

  async trocarSenha(userId: string, passwordHash: string, provisoria: boolean) {
    await this.db
      .transacao()
      .query('UPDATE users SET password_hash = $2, must_change_password = $3 WHERE id = $1', [
        userId,
        passwordHash,
        provisoria,
      ])
  }

  async encerrarSessoes(userId: string) {
    await this.db
      .transacao()
      .query(
        'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
        [userId],
      )
  }
}
