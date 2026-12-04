import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common'
import { hash } from '@node-rs/argon2'
import { isUUID } from 'class-validator'

import type { Sessao } from '../common/auth/sessao.js'
import { gerarSenhaProvisoria } from '../common/senha/senha.js'
import type { AlterarUsuarioDto, CriarUsuarioDto } from './dto/usuario.dto.js'
import { UsersRepository } from './users.repository.js'

export const MENSAGEM_UM_ADMINISTRADOR = 'A empresa precisa de pelo menos um administrador ativo'
const MENSAGEM_EMAIL_EM_USO = 'Já existe um usuário com este e-mail'

function violouUnicidade(erro: unknown) {
  return typeof erro === 'object' && erro !== null && (erro as { code?: string }).code === '23505'
}

@Injectable()
export class UsersService {
  constructor(private readonly usuarios: UsersRepository) {}

  listar() {
    return this.usuarios.listar()
  }

  async criar(dados: CriarUsuarioDto, sessao: Sessao) {
    const storeIds = await this.conferirLojas(dados.storeIds ?? [])

    const senhaProvisoria = gerarSenhaProvisoria()
    let id: string
    try {
      id = await this.usuarios.criar({
        tenantId: sessao.tenantId,
        name: dados.name,
        email: dados.email,
        passwordHash: await hash(senhaProvisoria),
        role: dados.role,
        storeIds,
      })
    } catch (erro) {
      if (violouUnicidade(erro)) throw new ConflictException(MENSAGEM_EMAIL_EM_USO)
      throw erro
    }
    // A senha provisória sai só nesta resposta; o banco guarda apenas o hash (ADR-007)
    return { ...(await this.usuarios.buscar(id))!, temporaryPassword: senhaProvisoria }
  }

  async alterar(id: string, dados: AlterarUsuarioDto, sessao: Sessao) {
    await this.encontrar(id)
    const deixaDeSerAdminAtivo = dados.role === 'operator' || dados.status === 'inactive'
    if (deixaDeSerAdminAtivo) {
      const restantes = (await this.usuarios.administradoresAtivos()).filter(
        (admin) => admin !== id,
      )
      if (restantes.length === 0) throw new UnprocessableEntityException(MENSAGEM_UM_ADMINISTRADOR)
      if (id === sessao.userId) {
        throw new UnprocessableEntityException('Você não pode inativar nem rebaixar a si mesmo')
      }
    }

    await this.usuarios.alterarVinculo(id, { role: dados.role, status: dados.status })
    if (dados.storeIds) {
      await this.usuarios.vincularLojas(
        sessao.tenantId,
        id,
        await this.conferirLojas(dados.storeIds),
      )
    }
    if (dados.status === 'inactive') await this.usuarios.encerrarSessoes(id)
    return this.usuarios.buscar(id)
  }

  async redefinirSenha(id: string) {
    await this.encontrar(id)
    const senhaProvisoria = gerarSenhaProvisoria()
    await this.usuarios.trocarSenha(id, await hash(senhaProvisoria), true)
    await this.usuarios.encerrarSessoes(id)
    return { temporaryPassword: senhaProvisoria }
  }

  private async encontrar(id: string) {
    const usuario = isUUID(id) ? await this.usuarios.buscar(id) : undefined
    if (!usuario) throw new NotFoundException('Usuário não encontrado')
    return usuario
  }

  private async conferirLojas(storeIds: string[]) {
    if (storeIds.length === 0) return storeIds
    const existentes = await this.usuarios.lojasDoTenant(storeIds)
    if (existentes.length !== storeIds.length) {
      throw new BadRequestException({
        message: 'Confira os campos destacados',
        fields: { storeIds: 'Escolha lojas válidas' },
      })
    }
    return storeIds
  }
}
