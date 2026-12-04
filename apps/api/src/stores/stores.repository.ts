import { Injectable } from '@nestjs/common'

import { Database } from '../common/database/database.js'
import type { AlterarConfiguracoesDto } from './dto/configuracoes.dto.js'
import type { AlterarLojaDto, CriarLojaDto } from './dto/loja.dto.js'

export interface Loja {
  id: string
  name: string
  cnpj: string | null
  address: string | null
  phone: string | null
}

export interface Configuracoes {
  requireOpenCashSession: boolean
  allowNegativeStock: boolean
  operatorMaxDiscountPercent: number
  timezone: string
}

const COLUNAS_LOJA = 'id, name, cnpj, address, phone'
const COLUNAS_CONFIGURACOES = `require_open_cash_session AS "requireOpenCashSession",
  allow_negative_stock AS "allowNegativeStock",
  operator_max_discount_percent AS "operatorMaxDiscountPercent",
  timezone`

const COLUNA_DA_CONFIGURACAO: Record<keyof Configuracoes, string> = {
  requireOpenCashSession: 'require_open_cash_session',
  allowNegativeStock: 'allow_negative_stock',
  operatorMaxDiscountPercent: 'operator_max_discount_percent',
  timezone: 'timezone',
}

@Injectable()
export class StoresRepository {
  constructor(private readonly db: Database) {}

  async buscar(id: string) {
    const { rows } = await this.db
      .transacao()
      .query<Loja>(`SELECT ${COLUNAS_LOJA} FROM stores WHERE id = $1`, [id])
    return rows[0]
  }

  async operadorVinculado(storeId: string, userId: string) {
    const { rowCount } = await this.db
      .transacao()
      .query('SELECT 1 FROM store_users WHERE store_id = $1 AND user_id = $2', [storeId, userId])
    return rowCount === 1
  }

  async criar(tenantId: string, dados: CriarLojaDto) {
    const client = this.db.transacao()
    const { rows } = await client.query<Loja>(
      `INSERT INTO stores (tenant_id, name, cnpj, address, phone) VALUES ($1, $2, $3, $4, $5)
       RETURNING ${COLUNAS_LOJA}`,
      [tenantId, dados.name, dados.cnpj ?? null, dados.address ?? null, dados.phone ?? null],
    )
    const loja = rows[0]!
    const configuracoes = await client.query<Configuracoes>(
      `INSERT INTO store_settings (tenant_id, store_id) VALUES ($1, $2)
       RETURNING ${COLUNAS_CONFIGURACOES}`,
      [tenantId, loja.id],
    )
    return { ...loja, settings: configuracoes.rows[0]! }
  }

  async alterar(id: string, dados: AlterarLojaDto) {
    const campos = (['name', 'cnpj', 'address', 'phone'] as const).filter(
      (campo) => dados[campo] !== undefined,
    )
    if (campos.length === 0) return this.buscar(id)
    const { rows } = await this.db.transacao().query<Loja>(
      `UPDATE stores SET ${campos.map((campo, i) => `${campo} = $${i + 2}`).join(', ')}
       WHERE id = $1 RETURNING ${COLUNAS_LOJA}`,
      [id, ...campos.map((campo) => dados[campo])],
    )
    return rows[0]
  }

  async configuracoes(storeId: string) {
    const { rows } = await this.db
      .transacao()
      .query<Configuracoes>(
        `SELECT ${COLUNAS_CONFIGURACOES} FROM store_settings WHERE store_id = $1`,
        [storeId],
      )
    return rows[0]
  }

  async alterarConfiguracoes(storeId: string, dados: AlterarConfiguracoesDto) {
    const campos = (Object.keys(COLUNA_DA_CONFIGURACAO) as (keyof Configuracoes)[]).filter(
      (campo) => dados[campo] !== undefined,
    )
    if (campos.length === 0) return this.configuracoes(storeId)
    const { rows } = await this.db.transacao().query<Configuracoes>(
      `UPDATE store_settings
       SET ${campos.map((campo, i) => `${COLUNA_DA_CONFIGURACAO[campo]} = $${i + 2}`).join(', ')}
       WHERE store_id = $1 RETURNING ${COLUNAS_CONFIGURACOES}`,
      [storeId, ...campos.map((campo) => dados[campo])],
    )
    return rows[0]
  }
}
