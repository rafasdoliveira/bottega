import { AsyncLocalStorage } from 'node:async_hooks'

import {
  Global,
  Inject,
  Injectable,
  Logger,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common'
import { Pool, type PoolClient, type QueryResultRow } from 'pg'

import { API_CONFIG, type ApiConfig } from '../config/config.js'

export const PG_POOL = Symbol('PG_POOL')

const logger = new Logger('Database')

export interface EscopoDoBanco {
  tenantId: string
  storeId?: string | null
}

@Injectable()
export class Database implements OnApplicationShutdown {
  private readonly transacaoAtual = new AsyncLocalStorage<PoolClient>()

  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async emTransacao<T>(escopo: EscopoDoBanco, trabalho: (client: PoolClient) => Promise<T>) {
    const client = await this.pool.connect()
    let conexaoQuebrada: Error | undefined
    try {
      await client.query('BEGIN')
      // set_config com is_local = true é o SET LOCAL do ADR-008, mas aceita parâmetro
      await client.query(
        `SELECT set_config('app.tenant_id', $1, true), set_config('app.store_id', $2, true)`,
        [escopo.tenantId, escopo.storeId ?? ''],
      )
      const resultado = await this.transacaoAtual.run(client, () => trabalho(client))
      await client.query('COMMIT')
      return resultado
    } catch (erro) {
      await client.query('ROLLBACK').catch((falha: Error) => {
        conexaoQuebrada = falha
      })
      throw erro
    } finally {
      // Conexão que nem o ROLLBACK aceita está num estado incerto: o pool a descarta
      client.release(conexaoQuebrada)
    }
  }

  transacao(): PoolClient {
    const client = this.transacaoAtual.getStore()
    if (!client) throw new Error('Consulta fora da transação da requisição')
    return client
  }

  // Só para as funções de autenticação, que rodam antes de o tenant ser conhecido
  async semTenant<T extends QueryResultRow>(sql: string, valores: unknown[]) {
    const { rows } = await this.pool.query<T>(sql, valores)
    return rows
  }

  async onApplicationShutdown() {
    await this.pool.end()
  }
}

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [API_CONFIG],
      useFactory: (config: ApiConfig) => {
        const pool = new Pool({ connectionString: config.databaseUrl })
        // Sem este listener, uma conexão ociosa que cai (banco reiniciado, rede) derruba o processo
        pool.on('error', (erro) => logger.error(`Conexão ociosa do pool caiu: ${erro.message}`))
        return pool
      },
    },
    Database,
  ],
  exports: [Database],
})
export class DatabaseModule {}
