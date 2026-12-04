import {
  BadRequestException,
  type CallHandler,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { PoolClient } from 'pg'
import { isUUID } from 'class-validator'
import { from, lastValueFrom } from 'rxjs'

import {
  ROTA_PUBLICA,
  type Papel,
  type RequisicaoAutenticada,
  type TokenDeAcesso,
} from '../auth/sessao.js'
import { Database } from '../database/database.js'
import { ACEITA_SENHA_PROVISORIA, PAPEIS } from '../auth/permissoes.js'
import { REQUER_LOJA } from './requer-loja.decorator.js'

export const MENSAGEM_SEM_ACESSO_A_EMPRESA = 'Você não tem acesso a esta empresa'
export const MENSAGEM_SEM_ACESSO_A_LOJA = 'Você não tem acesso a esta loja'
export const MENSAGEM_SEM_PERMISSAO = 'Você não tem permissão para esta operação'
export const MENSAGEM_TROCAR_SENHA = 'Troque a senha provisória para continuar'

// Só o primeiro nível do corpo e da query string; um tenant_id aninhado ainda é barrado pela RLS
// (WITH CHECK), mas com erro 500 em vez de 403
function tenantInformado(...origens: unknown[]) {
  for (const origem of origens) {
    if (typeof origem !== 'object' || origem === null) continue
    const { tenant_id, tenantId } = origem as Record<string, unknown>
    if (tenant_id !== undefined) return tenant_id
    if (tenantId !== undefined) return tenantId
  }
  return undefined
}

@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly db: Database,
  ) {}

  intercept(ctx: ExecutionContext, next: CallHandler) {
    const alvos = [ctx.getHandler(), ctx.getClass()]
    if (this.reflector.getAllAndOverride<boolean>(ROTA_PUBLICA, alvos)) return next.handle()

    const requisicao = ctx.switchToHttp().getRequest<RequisicaoAutenticada>()
    const token = requisicao.token as TokenDeAcesso

    const informado = tenantInformado(requisicao.body, requisicao.query)
    if (informado !== undefined && informado !== token.tid) {
      throw new ForbiddenException(MENSAGEM_SEM_ACESSO_A_EMPRESA)
    }

    const loja = requisicao.headers['x-store-id']
    const storeId = typeof loja === 'string' && loja !== '' ? loja : null
    if (!storeId && this.reflector.getAllAndOverride<boolean>(REQUER_LOJA, alvos)) {
      throw new BadRequestException('Selecione uma loja')
    }
    if (storeId && !isUUID(storeId)) throw new ForbiddenException(MENSAGEM_SEM_ACESSO_A_LOJA)

    return from(
      this.db.emTransacao({ tenantId: token.tid }, async (client) => {
        const { papel, senhaProvisoria } = await this.conferirVinculo(client, token.sub)
        if (
          senhaProvisoria &&
          !this.reflector.getAllAndOverride<boolean>(ACEITA_SENHA_PROVISORIA, alvos)
        ) {
          throw new ForbiddenException(MENSAGEM_TROCAR_SENHA)
        }
        const papeis = this.reflector.getAllAndOverride<Papel[] | undefined>(PAPEIS, alvos)
        if (papeis && !papeis.includes(papel)) throw new ForbiddenException(MENSAGEM_SEM_PERMISSAO)
        if (storeId) {
          await this.conferirLoja(client, storeId, token.sub, papel)
          await client.query(`SELECT set_config('app.store_id', $1, true)`, [storeId])
        }
        requisicao.sessao = { userId: token.sub, tenantId: token.tid, papel, storeId }
        return lastValueFrom(next.handle(), { defaultValue: undefined })
      }),
    )
  }

  private async conferirVinculo(client: PoolClient, userId: string) {
    const { rows } = await client.query<{
      role: Papel
      vinculo: string
      tenant: string
      must_change_password: boolean
    }>(
      `SELECT tu.role, tu.status AS vinculo, t.status AS tenant, u.must_change_password
       FROM tenant_users tu
       JOIN tenants t ON t.id = tu.tenant_id
       JOIN users u ON u.id = tu.user_id
       WHERE tu.user_id = $1`,
      [userId],
    )
    const vinculo = rows[0]
    if (!vinculo || vinculo.vinculo !== 'active' || vinculo.tenant !== 'active') {
      throw new ForbiddenException(MENSAGEM_SEM_ACESSO_A_EMPRESA)
    }
    return { papel: vinculo.role, senhaProvisoria: vinculo.must_change_password }
  }

  private async conferirLoja(client: PoolClient, storeId: string, userId: string, papel: Papel) {
    // O administrador acessa todas as lojas do tenant; o operador, só as vinculadas (SPEC-008)
    const { rowCount } =
      papel === 'admin'
        ? await client.query('SELECT 1 FROM stores WHERE id = $1', [storeId])
        : await client.query('SELECT 1 FROM store_users WHERE store_id = $1 AND user_id = $2', [
            storeId,
            userId,
          ])
    if (!rowCount) throw new ForbiddenException(MENSAGEM_SEM_ACESSO_A_LOJA)
  }
}
