import { Controller, Get, NotFoundException, Param } from '@nestjs/common'
import { isUUID } from 'class-validator'

import { type Sessao, SessaoAtual } from '../common/auth/sessao.js'
import { StoresRepository } from './stores.repository.js'

@Controller('stores')
export class StoresController {
  constructor(private readonly lojas: StoresRepository) {}

  @Get(':id')
  async buscar(@Param('id') id: string, @SessaoAtual() sessao: Sessao) {
    // Identificador malformado, de outro tenant ou inexistente: a API não diferencia (ADR-011)
    const loja = isUUID(id) ? await this.lojas.buscar(id, sessao) : undefined
    if (!loja) throw new NotFoundException('Loja não encontrada')
    return loja
  }
}
