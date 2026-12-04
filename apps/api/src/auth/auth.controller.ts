import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common'
import type { CookieOptions, Request, Response } from 'express'

import { AceitaSenhaProvisoria } from '../common/auth/permissoes.js'
import { Publica, type Sessao, SessaoAtual } from '../common/auth/sessao.js'
import { AuthService } from './auth.service.js'
import { LoginDto } from './dto/login.dto.js'
import { TrocarSenhaDto } from './dto/trocar-senha.dto.js'

const COOKIE_REFRESH = 'refresh_token'

// ADR-007: httpOnly, Secure, SameSite=Strict e só no caminho /auth
const opcoesDoCookie: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: '/auth',
}

function cookieDaRequisicao(requisicao: Request): string | undefined {
  const cookies = requisicao.cookies as Record<string, string> | undefined
  return cookies?.[COOKIE_REFRESH]
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Publica()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dados: LoginDto, @Res({ passthrough: true }) resposta: Response) {
    const sessao = await this.auth.login(dados.email, dados.password)
    resposta.cookie(COOKIE_REFRESH, sessao.refreshToken, {
      ...opcoesDoCookie,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    })
    return { accessToken: sessao.accessToken, mustChangePassword: sessao.mustChangePassword }
  }

  @Publica()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() requisicao: Request, @Res({ passthrough: true }) resposta: Response) {
    const sessao = await this.auth.renovar(cookieDaRequisicao(requisicao))
    resposta.cookie(COOKIE_REFRESH, sessao.refreshToken, {
      ...opcoesDoCookie,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    })
    return { accessToken: sessao.accessToken }
  }

  @Publica()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() requisicao: Request, @Res({ passthrough: true }) resposta: Response) {
    await this.auth.encerrar(cookieDaRequisicao(requisicao))
    resposta.clearCookie(COOKIE_REFRESH, opcoesDoCookie)
  }

  @Post('change-password')
  @HttpCode(204)
  @AceitaSenhaProvisoria()
  async trocarSenha(@Body() dados: TrocarSenhaDto, @SessaoAtual() sessao: Sessao) {
    await this.auth.trocarSenha(sessao, dados.currentPassword, dados.newPassword)
  }

  @Get('me')
  me(@SessaoAtual() sessao: Sessao) {
    return this.auth.perfil(sessao)
  }
}
