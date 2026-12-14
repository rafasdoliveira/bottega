import { Body, Controller, Get, HttpStatus, Param, Post, Res } from '@nestjs/common'
import type { Response } from 'express'

import { Papeis } from '../common/auth/permissoes.js'
import { type Sessao, SessaoAtual } from '../common/auth/sessao.js'
import { ChaveDeIdempotencia } from '../common/idempotencia/chave-de-idempotencia.js'
import { RequerLoja } from '../common/tenant/requer-loja.decorator.js'
import { AjusteDeEstoqueDto, EntradaDeEstoqueDto } from './dto/movimentacao.dto.js'
import type { Resultado } from './stock.service.js'
import { StockService } from './stock.service.js'

// A repetição com a mesma chave responde 200 com a movimentação original, não 201 (ADR-010)
function responder(resposta: Response, { movimentacao, repetida }: Resultado) {
  resposta.status(repetida ? HttpStatus.OK : HttpStatus.CREATED)
  return movimentacao
}

// Saldo e custo são da loja selecionada (X-Store-Id), que o interceptor já conferiu
@Controller()
@RequerLoja()
@Papeis('admin')
export class StockController {
  constructor(private readonly estoque: StockService) {}

  @Post('stock/entries')
  async registrarEntrada(
    @Body() dados: EntradaDeEstoqueDto,
    @ChaveDeIdempotencia() chave: string,
    @SessaoAtual() sessao: Sessao,
    @Res({ passthrough: true }) resposta: Response,
  ) {
    return responder(resposta, await this.estoque.registrarEntrada(sessao, chave, dados))
  }

  @Post('stock/adjustments')
  async registrarAjuste(
    @Body() dados: AjusteDeEstoqueDto,
    @ChaveDeIdempotencia() chave: string,
    @SessaoAtual() sessao: Sessao,
    @Res({ passthrough: true }) resposta: Response,
  ) {
    return responder(resposta, await this.estoque.registrarAjuste(sessao, chave, dados))
  }

  // O histórico mostra custos: só o administrador consulta (SPEC-003, "Quem usa")
  @Get('products/:id/stock-movements')
  listar(@Param('id') id: string, @SessaoAtual() sessao: Sessao) {
    return this.estoque.listar(sessao.storeId!, id)
  }
}
