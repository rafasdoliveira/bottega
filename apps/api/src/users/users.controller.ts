import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common'

import { Papeis } from '../common/auth/permissoes.js'
import { type Sessao, SessaoAtual } from '../common/auth/sessao.js'
import { AlterarUsuarioDto, CriarUsuarioDto } from './dto/usuario.dto.js'
import { UsersService } from './users.service.js'

@Controller('users')
@Papeis('admin')
export class UsersController {
  constructor(private readonly usuarios: UsersService) {}

  @Get()
  listar() {
    return this.usuarios.listar()
  }

  @Post()
  criar(@Body() dados: CriarUsuarioDto, @SessaoAtual() sessao: Sessao) {
    return this.usuarios.criar(dados, sessao)
  }

  @Patch(':id')
  alterar(
    @Param('id') id: string,
    @Body() dados: AlterarUsuarioDto,
    @SessaoAtual() sessao: Sessao,
  ) {
    return this.usuarios.alterar(id, dados, sessao)
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  redefinirSenha(@Param('id') id: string) {
    return this.usuarios.redefinirSenha(id)
  }
}
