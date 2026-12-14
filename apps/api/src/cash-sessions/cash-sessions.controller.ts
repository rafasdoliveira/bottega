import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common'
import type { Response } from 'express'

import { type Sessao, SessaoAtual } from '../common/auth/sessao.js'
import { ChaveDeIdempotencia } from '../common/idempotencia/chave-de-idempotencia.js'
import { RequerLoja } from '../common/tenant/requer-loja.decorator.js'
import { CashSessionsService } from './cash-sessions.service.js'
import {
  AbrirCaixaDto,
  FecharCaixaDto,
  FiltroDeSessoesDto,
  MovimentacaoDeCaixaDto,
} from './dto/caixa.dto.js'

// Sessões da loja selecionada (X-Store-Id); quem pode o quê está no service (SPEC-005 CA-9)
@Controller('cash-sessions')
@RequerLoja()
export class CashSessionsController {
  constructor(private readonly caixas: CashSessionsService) {}

  @Post()
  abrir(@Body() dados: AbrirCaixaDto, @SessaoAtual() sessao: Sessao) {
    return this.caixas.abrir(sessao, dados)
  }

  @Get('current')
  atual(@SessaoAtual() sessao: Sessao) {
    return this.caixas.atual(sessao)
  }

  @Get()
  listar(@Query() filtro: FiltroDeSessoesDto, @SessaoAtual() sessao: Sessao) {
    return this.caixas.listar(sessao, filtro)
  }

  @Get(':id/summary')
  resumo(@Param('id') id: string, @SessaoAtual() sessao: Sessao) {
    return this.caixas.resumo(sessao, id)
  }

  @Post(':id/movements')
  async movimentar(
    @Param('id') id: string,
    @Body() dados: MovimentacaoDeCaixaDto,
    @ChaveDeIdempotencia() chave: string,
    @SessaoAtual() sessao: Sessao,
    @Res({ passthrough: true }) resposta: Response,
  ) {
    const { movimentacao, repetida } = await this.caixas.movimentar(sessao, id, chave, dados)
    // A repetição com a mesma chave responde 200 com a movimentação original (ADR-010)
    resposta.status(repetida ? HttpStatus.OK : HttpStatus.CREATED)
    return movimentacao
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  fechar(@Param('id') id: string, @Body() dados: FecharCaixaDto, @SessaoAtual() sessao: Sessao) {
    return this.caixas.fechar(sessao, id, dados)
  }
}
