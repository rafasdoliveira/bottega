import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common'
import { isUUID } from 'class-validator'

import { Papeis } from '../common/auth/permissoes.js'
import { type Sessao, SessaoAtual } from '../common/auth/sessao.js'
import { MENSAGEM_SEM_ACESSO_A_LOJA } from '../common/tenant/tenant-context.interceptor.js'
import { AlterarConfiguracoesDto } from './dto/configuracoes.dto.js'
import { AlterarLojaDto, CriarLojaDto } from './dto/loja.dto.js'
import { StoresRepository } from './stores.repository.js'

@Controller('stores')
export class StoresController {
  constructor(private readonly lojas: StoresRepository) {}

  @Post()
  @Papeis('admin')
  criar(@Body() dados: CriarLojaDto, @SessaoAtual() sessao: Sessao) {
    return this.lojas.criar(sessao.tenantId, dados)
  }

  @Get(':id')
  async buscar(@Param('id') id: string, @SessaoAtual() sessao: Sessao) {
    return this.acessar(id, sessao)
  }

  @Patch(':id')
  @Papeis('admin')
  async alterar(
    @Param('id') id: string,
    @Body() dados: AlterarLojaDto,
    @SessaoAtual() sessao: Sessao,
  ) {
    await this.acessar(id, sessao)
    return this.lojas.alterar(id, dados)
  }

  @Get(':id/settings')
  async configuracoes(@Param('id') id: string, @SessaoAtual() sessao: Sessao) {
    await this.acessar(id, sessao)
    return this.lojas.configuracoes(id)
  }

  @Patch(':id/settings')
  @Papeis('admin')
  async alterarConfiguracoes(
    @Param('id') id: string,
    @Body() dados: AlterarConfiguracoesDto,
    @SessaoAtual() sessao: Sessao,
  ) {
    await this.acessar(id, sessao)
    return this.lojas.alterarConfiguracoes(id, dados)
  }

  // Loja de outro tenant ou inexistente: 404, sem diferenciar (ADR-011). Loja do tenant a que o
  // operador não está vinculado: 403 (SPEC-008 CA-9)
  private async acessar(id: string, sessao: Sessao) {
    const loja = isUUID(id) ? await this.lojas.buscar(id) : undefined
    if (!loja) throw new NotFoundException('Loja não encontrada')
    if (sessao.papel === 'operator' && !(await this.lojas.operadorVinculado(id, sessao.userId))) {
      throw new ForbiddenException(MENSAGEM_SEM_ACESSO_A_LOJA)
    }
    return loja
  }
}
