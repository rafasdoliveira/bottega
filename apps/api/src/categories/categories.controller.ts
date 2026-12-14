import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common'

import { Papeis } from '../common/auth/permissoes.js'
import { type Sessao, SessaoAtual } from '../common/auth/sessao.js'
import { CategoriesService } from './categories.service.js'
import { CategoriaDto } from './dto/categoria.dto.js'

@Controller('categories')
export class CategoriesController {
  constructor(private readonly categorias: CategoriesService) {}

  @Get()
  listar() {
    return this.categorias.listar()
  }

  @Post()
  @Papeis('admin')
  criar(@Body() dados: CategoriaDto, @SessaoAtual() sessao: Sessao) {
    return this.categorias.criar(sessao.tenantId, dados.name)
  }

  @Patch(':id')
  @Papeis('admin')
  renomear(@Param('id') id: string, @Body() dados: CategoriaDto) {
    return this.categorias.renomear(id, dados.name)
  }
}
