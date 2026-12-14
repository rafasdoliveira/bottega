import { Injectable } from '@nestjs/common'

import { Database } from '../common/database/database.js'

export interface Categoria {
  id: string
  name: string
}

@Injectable()
export class CategoriesRepository {
  constructor(private readonly db: Database) {}

  async listar() {
    const { rows } = await this.db
      .transacao()
      .query<Categoria>('SELECT id, name FROM categories ORDER BY lower(name)')
    return rows
  }

  async buscar(id: string) {
    const { rows } = await this.db
      .transacao()
      .query<Categoria>('SELECT id, name FROM categories WHERE id = $1', [id])
    return rows[0]
  }

  async criar(tenantId: string, nome: string) {
    const { rows } = await this.db
      .transacao()
      .query<Categoria>(
        'INSERT INTO categories (tenant_id, name) VALUES ($1, $2) RETURNING id, name',
        [tenantId, nome],
      )
    return rows[0]!
  }

  async renomear(id: string, nome: string) {
    const { rows } = await this.db
      .transacao()
      .query<Categoria>('UPDATE categories SET name = $2 WHERE id = $1 RETURNING id, name', [
        id,
        nome,
      ])
    return rows[0]
  }
}
