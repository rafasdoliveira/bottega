import { createHash } from 'node:crypto'

import {
  BadRequestException,
  createParamDecorator,
  type ExecutionContext,
  UnprocessableEntityException,
} from '@nestjs/common'
import { isUUID } from 'class-validator'
import type { Request } from 'express'

/** Valor do cabeçalho `Idempotency-Key`, obrigatório nas operações com efeito em saldo (ADR-010). */
export const ChaveDeIdempotencia = createParamDecorator((_dado: unknown, ctx: ExecutionContext) => {
  const chave = ctx.switchToHttp().getRequest<Request>().header('Idempotency-Key')
  if (!chave || !isUUID(chave)) {
    throw new BadRequestException('Envie o cabeçalho Idempotency-Key com um UUID')
  }
  return chave
})

/** Hash do corpo já validado, guardado com a chave para reconhecer a repetição (ADR-010). */
export function hashDaRequisicao(corpo: Record<string, unknown>) {
  return createHash('sha256').update(JSON.stringify(corpo)).digest('hex')
}

export function operacaoJaRegistrada() {
  return new UnprocessableEntityException('Esta operação já foi registrada com outros dados')
}
