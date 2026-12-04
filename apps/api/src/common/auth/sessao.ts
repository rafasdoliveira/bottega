import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common'
import type { Request } from 'express'

export type Papel = 'admin' | 'operator'

/** Dados do token de acesso; o público (`aud`) das lojas é "store" (ADR-012). */
export interface TokenDeAcesso {
  sub: string
  tid: string
}

/** Sessão conferida no banco a cada requisição (SPEC-001). */
export interface Sessao {
  userId: string
  tenantId: string
  papel: Papel
  storeId: string | null
}

export interface RequisicaoAutenticada extends Request {
  token?: TokenDeAcesso
  sessao?: Sessao
}

export const PUBLICO_DAS_LOJAS = 'store'

export const ROTA_PUBLICA = 'rotaPublica'
export const Publica = () => SetMetadata(ROTA_PUBLICA, true)

export const SessaoAtual = createParamDecorator((_dado: unknown, ctx: ExecutionContext) => {
  const sessao = ctx.switchToHttp().getRequest<RequisicaoAutenticada>().sessao
  if (!sessao) throw new Error('Rota sem sessão: falta o TenantContextInterceptor')
  return sessao
})
