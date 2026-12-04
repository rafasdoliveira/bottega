import { Injectable } from '@nestjs/common'

import type { Sessao } from '../common/auth/sessao.js'
import { Database } from '../common/database/database.js'

@Injectable()
export class StoresRepository {
  constructor(private readonly db: Database) {}

  /** A RLS já limita ao tenant; o operador vê só as lojas vinculadas a ele. */
  async buscar(id: string, sessao: Sessao) {
    const { rows } =
      sessao.papel === 'admin'
        ? await this.db
            .transacao()
            .query<{ id: string; name: string }>('SELECT id, name FROM stores WHERE id = $1', [id])
        : await this.db.transacao().query<{ id: string; name: string }>(
            `SELECT s.id, s.name FROM stores s
             JOIN store_users su ON su.store_id = s.id
             WHERE s.id = $1 AND su.user_id = $2`,
            [id, sessao.userId],
          )
    return rows[0]
  }
}
