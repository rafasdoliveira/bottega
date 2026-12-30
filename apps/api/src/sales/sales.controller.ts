import { Body, Controller, HttpStatus, Post, Res } from '@nestjs/common'
import type { Response } from 'express'

import { type Sessao, SessaoAtual } from '../common/auth/sessao.js'
import { ChaveDeIdempotencia } from '../common/idempotencia/chave-de-idempotencia.js'
import { RequerLoja } from '../common/tenant/requer-loja.decorator.js'
import { RegistrarVendaDto } from './dto/venda.dto.js'
import { SalesService } from './sales.service.js'

@Controller('sales')
@RequerLoja()
export class SalesController {
  constructor(private readonly vendas: SalesService) {}

  @Post()
  async registrar(
    @Body() dados: RegistrarVendaDto,
    @ChaveDeIdempotencia() chave: string,
    @SessaoAtual() sessao: Sessao,
    @Res({ passthrough: true }) resposta: Response,
  ) {
    const { venda, repetida } = await this.vendas.registrar(sessao, chave, dados)
    // A repetição com a mesma chave responde 200 com a venda original (ADR-010)
    resposta.status(repetida ? HttpStatus.OK : HttpStatus.CREATED)
    return venda
  }
}
