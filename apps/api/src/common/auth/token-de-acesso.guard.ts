import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'

import {
  PUBLICO_DAS_LOJAS,
  ROTA_PUBLICA,
  type RequisicaoAutenticada,
  type TokenDeAcesso,
} from './sessao.js'

export const MENSAGEM_SESSAO_EXPIRADA = 'Sua sessão expirou. Entre novamente.'

/** Primeira etapa das rotas protegidas: só confere o JWT. Vínculo e loja ficam no interceptor. */
@Injectable()
export class TokenDeAcessoGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const publica = this.reflector.getAllAndOverride<boolean>(ROTA_PUBLICA, [
      ctx.getHandler(),
      ctx.getClass(),
    ])
    if (publica) return true

    const requisicao = ctx.switchToHttp().getRequest<RequisicaoAutenticada>()
    const [tipo, token] = requisicao.headers.authorization?.split(' ') ?? []
    if (tipo !== 'Bearer' || !token) throw new UnauthorizedException(MENSAGEM_SESSAO_EXPIRADA)

    try {
      requisicao.token = await this.jwt.verifyAsync<TokenDeAcesso>(token, {
        audience: PUBLICO_DAS_LOJAS,
      })
    } catch {
      throw new UnauthorizedException(MENSAGEM_SESSAO_EXPIRADA)
    }
    return true
  }
}
