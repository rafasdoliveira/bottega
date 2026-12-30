import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common'
import { isUUID } from 'class-validator'

import type { Sessao as SessaoDaRequisicao } from '../common/auth/sessao.js'
import { violouUnicidade } from '../common/database/erros-do-banco.js'
import { erroNoCampo } from '../common/errors/filtro-de-erros.js'
import { formatarDinheiro } from '../common/formatacao/formatacao.js'
import {
  hashDaRequisicao,
  operacaoJaRegistrada,
} from '../common/idempotencia/chave-de-idempotencia.js'
import { CashSessionsRepository, type Totais } from './cash-sessions.repository.js'
import type {
  AbrirCaixaDto,
  FecharCaixaDto,
  FiltroDeSessoesDto,
  MovimentacaoDeCaixaDto,
} from './dto/caixa.dto.js'

const MENSAGEM_NAO_ENCONTRADO = 'Caixa não encontrado'
const MENSAGEM_DE_OUTRO_OPERADOR = 'Este caixa é de outro operador'

/** Valor inicial + vendas + entradas − saídas − estornos, só em dinheiro (SPEC-005). */
function dinheiroEsperado(valorInicial: number, totais: Totais) {
  return (
    valorInicial +
    totais.cashSales +
    totais.manualEntries -
    totais.manualWithdrawals -
    totais.cashRefunds
  )
}

type ComTexto<T extends Record<string, number>> = T & {
  [Campo in keyof T & string as `${Campo}Formatted`]: string
}

function comTexto<T extends Record<string, number>>(valores: T) {
  return Object.fromEntries(
    Object.entries(valores).flatMap(([campo, valor]) => [
      [campo, valor],
      [`${campo}Formatted`, formatarDinheiro(valor)],
    ]),
  ) as ComTexto<T>
}

export interface ResultadoDaMovimentacao {
  movimentacao: Awaited<ReturnType<CashSessionsRepository['movimentar']>>
  repetida: boolean
}

@Injectable()
export class CashSessionsService {
  constructor(private readonly caixas: CashSessionsRepository) {}

  async abrir(sessao: SessaoDaRequisicao, dados: AbrirCaixaDto) {
    let id: string
    try {
      id = await this.caixas.abrir(
        sessao.tenantId,
        sessao.storeId!,
        sessao.userId,
        dados.openingAmount,
      )
    } catch (erro) {
      // O índice único também segura duas aberturas simultâneas (CA-2)
      if (violouUnicidade(erro, 'cash_sessions_uma_aberta_key')) {
        throw new ConflictException('Você já possui um caixa aberto')
      }
      throw erro
    }
    return (await this.caixas.buscar(id, sessao.storeId!))!
  }

  async atual(sessao: SessaoDaRequisicao) {
    const aberta = await this.caixas.aberta(sessao.storeId!, sessao.userId)
    if (!aberta) throw new NotFoundException('Nenhum caixa aberto')
    return aberta
  }

  listar(sessao: SessaoDaRequisicao, filtro: FiltroDeSessoesDto) {
    const from = filtro.from || undefined
    const to = filtro.to || undefined
    if (from && to && from > to) {
      throw erroNoCampo('to', 'Informe uma data final igual ou posterior à inicial')
    }
    // Tabela de papéis da SPEC-008: o operador vê só as próprias sessões
    const userId = sessao.papel === 'admin' ? undefined : sessao.userId
    return this.caixas.listar({ storeId: sessao.storeId!, userId, from, to })
  }

  async resumo(sessao: SessaoDaRequisicao, id: string) {
    const caixa = isUUID(id) ? await this.caixas.buscar(id, sessao.storeId!) : undefined
    if (!caixa) throw new NotFoundException(MENSAGEM_NAO_ENCONTRADO)
    this.conferirAcesso(sessao, caixa.user.id, true)
    const totais = await this.caixas.totais(id)
    return {
      cashSessionId: caixa.id,
      status: caixa.status,
      ...comTexto({
        openingAmount: caixa.openingAmount,
        cashSales: totais.cashSales,
        ...(await this.caixas.totaisSemDinheiro(id)),
        manualEntries: totais.manualEntries,
        manualWithdrawals: totais.manualWithdrawals,
        cashRefunds: totais.cashRefunds,
        // Fechado, vale o esperado gravado no fechamento, base da diferença registrada (CA-10)
        expectedCash: caixa.expectedAmount ?? dinheiroEsperado(caixa.openingAmount, totais),
      }),
    }
  }

  async movimentar(
    sessao: SessaoDaRequisicao,
    id: string,
    chave: string,
    dados: MovimentacaoDeCaixaDto,
  ): Promise<ResultadoDaMovimentacao> {
    const caixa = await this.travar(id, sessao.storeId!)
    // Só quem abriu movimenta; o administrador consulta e fecha (SPEC-005, "Quem usa")
    this.conferirAcesso(sessao, caixa.userId, false)

    const operacao = {
      cashSessionId: id,
      type: dados.type,
      amount: dados.amount,
      description: dados.description.trim(),
    }
    // Depois da trava: a repetição simultânea já enxerga a movimentação que chegou antes
    const hash = hashDaRequisicao(operacao)
    const anterior = await this.caixas.buscarMovimentacaoPorChave(chave)
    if (anterior) {
      if (anterior.hash !== hash) throw operacaoJaRegistrada()
      return { movimentacao: anterior.movimentacao, repetida: true }
    }

    if (!caixa.aberta) throw new UnprocessableEntityException('Este caixa está fechado')
    if (operacao.type === 'withdrawal') {
      const disponivel = dinheiroEsperado(caixa.valorInicial, await this.caixas.totais(id))
      if (operacao.amount > disponivel) {
        throw new UnprocessableEntityException('Valor maior que o dinheiro disponível no caixa')
      }
    }

    try {
      const movimentacao = await this.caixas.movimentar({
        tenantId: sessao.tenantId,
        sessaoId: id,
        userId: sessao.userId,
        type: operacao.type,
        amount: operacao.amount,
        description: operacao.description,
        idempotencyKey: chave,
        requestHash: hash,
      })
      return { movimentacao, repetida: false }
    } catch (erro) {
      // A mesma chave, ao mesmo tempo, em outra sessão: o hash difere, então é recusa (ADR-010)
      if (violouUnicidade(erro, 'cash_movements_idempotency_key')) throw operacaoJaRegistrada()
      throw erro
    }
  }

  async fechar(sessao: SessaoDaRequisicao, id: string, dados: FecharCaixaDto) {
    const caixa = await this.travar(id, sessao.storeId!)
    this.conferirAcesso(sessao, caixa.userId, true)
    if (!caixa.aberta) throw new ConflictException('Este caixa já está fechado')

    const esperado = dinheiroEsperado(caixa.valorInicial, await this.caixas.totais(id))
    await this.caixas.fechar(id, {
      contado: dados.countedAmount,
      esperado,
      fechadoPor: sessao.userId,
    })
    return (await this.caixas.buscar(id, sessao.storeId!))!
  }

  /** Caixa aberto de quem vende, travado até o fim da transação da venda (SPEC-004). */
  travarAberto(sessao: SessaoDaRequisicao) {
    return this.caixas.travarAberta(sessao.storeId!, sessao.userId)
  }

  /** Dinheiro de uma venda, sem o troco, no caixa travado por `travarAberto`. */
  async registrarVenda(
    sessao: SessaoDaRequisicao,
    sessaoId: string,
    saleId: string,
    amount: number,
  ) {
    await this.caixas.registrarVenda({
      tenantId: sessao.tenantId,
      sessaoId,
      userId: sessao.userId,
      saleId,
      amount,
    })
  }

  private async travar(id: string, storeId: string) {
    const caixa = isUUID(id) ? await this.caixas.travar(id, storeId) : undefined
    if (!caixa) throw new NotFoundException(MENSAGEM_NAO_ENCONTRADO)
    return caixa
  }

  private conferirAcesso(sessao: SessaoDaRequisicao, dono: string, adminPode: boolean) {
    const permitido = dono === sessao.userId || (adminPode && sessao.papel === 'admin')
    if (!permitido) throw new ForbiddenException(MENSAGEM_DE_OUTRO_OPERADOR)
  }
}
