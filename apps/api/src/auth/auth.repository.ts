import { Injectable } from '@nestjs/common'
import type { PoolClient } from 'pg'

import type { Papel } from '../common/auth/sessao.js'
import { Database } from '../common/database/database.js'

export interface CredencialDeLogin {
  user_id: string
  password_hash: string
  tenant_id: string
  link_status: string
  tenant_status: string
}

export interface RefreshTokenGravado {
  id: string
  tenant_id: string
  user_id: string
  session_id: string
  expires_at: Date
  used_at: Date | null
  revoked_at: Date | null
}

interface NovoRefreshToken {
  tenantId: string
  userId: string
  sessionId: string
  tokenHash: string
}

@Injectable()
export class AuthRepository {
  constructor(private readonly db: Database) {}

  async buscarCredencial(email: string) {
    const [linha] = await this.db.semTenant<CredencialDeLogin>(
      'SELECT * FROM auth_find_login($1)',
      [email],
    )
    return linha
  }

  async buscarRefreshToken(tokenHash: string) {
    const [linha] = await this.db.semTenant<RefreshTokenGravado>(
      'SELECT * FROM auth_find_refresh_token($1)',
      [tokenHash],
    )
    return linha
  }

  async gravarRefreshToken(client: PoolClient, novo: NovoRefreshToken) {
    await client.query(
      `INSERT INTO refresh_tokens (tenant_id, user_id, session_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4, now() + interval '7 days')`,
      [novo.tenantId, novo.userId, novo.sessionId, novo.tokenHash],
    )
  }

  /** Marca o token como trocado; falso se ele já tinha sido usado ou revogado (reuso). */
  async marcarComoUsado(client: PoolClient, id: string) {
    const { rowCount } = await client.query(
      `UPDATE refresh_tokens SET used_at = now()
       WHERE id = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()`,
      [id],
    )
    return rowCount === 1
  }

  async jaFoiUsado(client: PoolClient, id: string) {
    // Lido depois do UPDATE que esperou a trava: enxerga o used_at gravado por um refresh simultâneo
    const { rows } = await client.query<{ used_at: Date | null }>(
      'SELECT used_at FROM refresh_tokens WHERE id = $1',
      [id],
    )
    return rows[0]?.used_at != null
  }

  async revogarSessao(client: PoolClient, sessionId: string) {
    await client.query(
      'UPDATE refresh_tokens SET revoked_at = now() WHERE session_id = $1 AND revoked_at IS NULL',
      [sessionId],
    )
  }

  async vinculoAtivo(client: PoolClient, userId: string) {
    const { rowCount } = await client.query(
      `SELECT 1 FROM tenant_users tu JOIN tenants t ON t.id = tu.tenant_id
       WHERE tu.user_id = $1 AND tu.status = 'active' AND t.status = 'active'`,
      [userId],
    )
    return rowCount === 1
  }

  async precisaTrocarSenha(client: PoolClient, userId: string) {
    const { rows } = await client.query<{ must_change_password: boolean }>(
      'SELECT must_change_password FROM users WHERE id = $1',
      [userId],
    )
    return rows[0]?.must_change_password ?? false
  }

  async hashDaSenha(client: PoolClient, userId: string) {
    const { rows } = await client.query<{ hash: string | null }>(
      'SELECT auth_password_hash($1) AS hash',
      [userId],
    )
    return rows[0]?.hash ?? undefined
  }

  async gravarSenha(client: PoolClient, userId: string, passwordHash: string) {
    await client.query(
      'UPDATE users SET password_hash = $2, must_change_password = false WHERE id = $1',
      [userId, passwordHash],
    )
  }

  async perfil(client: PoolClient, userId: string, papel: Papel) {
    const usuario = await client.query<{
      id: string
      name: string
      email: string
      must_change_password: boolean
    }>('SELECT id, name, email, must_change_password FROM users WHERE id = $1', [userId])
    const tenant = await client.query<{ id: string; name: string }>('SELECT id, name FROM tenants')
    const lojas =
      papel === 'admin'
        ? await client.query<{ id: string; name: string }>(
            'SELECT id, name FROM stores ORDER BY name',
          )
        : await client.query<{ id: string; name: string }>(
            `SELECT s.id, s.name FROM stores s
             JOIN store_users su ON su.store_id = s.id
             WHERE su.user_id = $1 ORDER BY s.name`,
            [userId],
          )
    return { usuario: usuario.rows[0]!, tenant: tenant.rows[0]!, lojas: lojas.rows }
  }
}
