import { createHash, randomBytes, randomUUID } from 'node:crypto'

import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { hash, verify } from '@node-rs/argon2'

import { MENSAGEM_SESSAO_EXPIRADA } from '../common/auth/token-de-acesso.guard.js'
import { PUBLICO_DAS_LOJAS, type Sessao, type TokenDeAcesso } from '../common/auth/sessao.js'
import { Database } from '../common/database/database.js'
import { MENSAGEM_SEM_ACESSO_A_EMPRESA } from '../common/tenant/tenant-context.interceptor.js'
import { AuthRepository } from './auth.repository.js'

export const MENSAGEM_LOGIN_INVALIDO = 'E-mail ou senha incorretos'

export interface SessaoAberta {
  accessToken: string
  refreshToken: string
  mustChangePassword?: boolean
}

function hashDoRefreshToken(token: string) {
  // O refresh token já é aleatório de 256 bits: SHA-256 basta, sem o custo do argon2
  return createHash('sha256').update(token).digest('hex')
}

@Injectable()
export class AuthService {
  // Hash de uma senha qualquer, para o login de e-mail inexistente gastar o mesmo tempo
  private readonly hashFicticio = hash(randomUUID())

  constructor(
    private readonly repositorio: AuthRepository,
    private readonly db: Database,
    private readonly jwt: JwtService,
  ) {}

  async login(email: string, senha: string): Promise<SessaoAberta> {
    const credencial = await this.repositorio.buscarCredencial(email)
    const senhaConfere = await verify(credencial?.password_hash ?? (await this.hashFicticio), senha)
    if (!credencial || !senhaConfere || credencial.link_status !== 'active') {
      throw new UnauthorizedException(MENSAGEM_LOGIN_INVALIDO)
    }
    if (credencial.tenant_status !== 'active') {
      throw new ForbiddenException(MENSAGEM_SEM_ACESSO_A_EMPRESA)
    }

    const refreshToken = randomBytes(32).toString('base64url')
    const mustChangePassword = await this.db.emTransacao(
      { tenantId: credencial.tenant_id },
      async (client) => {
        await this.repositorio.gravarRefreshToken(client, {
          tenantId: credencial.tenant_id,
          userId: credencial.user_id,
          sessionId: randomUUID(),
          tokenHash: hashDoRefreshToken(refreshToken),
        })
        return this.repositorio.precisaTrocarSenha(client, credencial.user_id)
      },
    )
    return {
      accessToken: await this.emitirTokenDeAcesso(credencial.user_id, credencial.tenant_id),
      refreshToken,
      mustChangePassword,
    }
  }

  async renovar(refreshToken: string | undefined): Promise<SessaoAberta> {
    const gravado = refreshToken
      ? await this.repositorio.buscarRefreshToken(hashDoRefreshToken(refreshToken))
      : undefined
    if (!gravado) throw new UnauthorizedException(MENSAGEM_SESSAO_EXPIRADA)

    const novoToken = randomBytes(32).toString('base64url')
    const renovado = await this.db.emTransacao({ tenantId: gravado.tenant_id }, async (client) => {
      if (!(await this.repositorio.marcarComoUsado(client, gravado.id))) {
        // Reuso de um token já trocado indica roubo: a sessão inteira cai (ADR-007, CA-13)
        if (await this.repositorio.jaFoiUsado(client, gravado.id)) {
          await this.repositorio.revogarSessao(client, gravado.session_id)
        }
        return false
      }
      if (!(await this.repositorio.vinculoAtivo(client, gravado.user_id))) return false
      await this.repositorio.gravarRefreshToken(client, {
        tenantId: gravado.tenant_id,
        userId: gravado.user_id,
        sessionId: gravado.session_id,
        tokenHash: hashDoRefreshToken(novoToken),
      })
      return true
    })
    if (!renovado) throw new UnauthorizedException(MENSAGEM_SESSAO_EXPIRADA)

    return {
      accessToken: await this.emitirTokenDeAcesso(gravado.user_id, gravado.tenant_id),
      refreshToken: novoToken,
    }
  }

  async encerrar(refreshToken: string | undefined) {
    if (!refreshToken) return
    const gravado = await this.repositorio.buscarRefreshToken(hashDoRefreshToken(refreshToken))
    if (!gravado) return
    await this.db.emTransacao({ tenantId: gravado.tenant_id }, (client) =>
      this.repositorio.revogarSessao(client, gravado.session_id),
    )
  }

  async trocarSenha(sessao: Sessao, senhaAtual: string, novaSenha: string) {
    const client = this.db.transacao()
    const hashAtual = await this.repositorio.hashDaSenha(client, sessao.userId)
    if (!hashAtual || !(await verify(hashAtual, senhaAtual))) {
      throw new UnprocessableEntityException('A senha atual não confere')
    }
    await this.repositorio.gravarSenha(client, sessao.userId, await hash(novaSenha))
  }

  async perfil(sessao: Sessao) {
    const { usuario, tenant, lojas } = await this.repositorio.perfil(
      this.db.transacao(),
      sessao.userId,
      sessao.papel,
    )
    return {
      user: {
        id: usuario.id,
        name: usuario.name,
        email: usuario.email,
        mustChangePassword: usuario.must_change_password,
      },
      tenant,
      role: sessao.papel,
      stores: lojas,
    }
  }

  private emitirTokenDeAcesso(userId: string, tenantId: string) {
    const conteudo: TokenDeAcesso = { sub: userId, tid: tenantId }
    return this.jwt.signAsync(conteudo, { audience: PUBLICO_DAS_LOJAS, expiresIn: '15m' })
  }
}
