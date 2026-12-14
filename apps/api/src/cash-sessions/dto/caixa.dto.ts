import { IsIn, IsInt, IsISO8601, IsString, Matches, Max, MaxLength, Min } from 'class-validator'

import { FiltroOpcional } from '../../common/validacao/opcional.js'

// Centavos ficam abaixo do maior inteiro exato do JavaScript (ADR-009)
const MAXIMO = 1_000_000_000_000
const MENSAGEM_VALOR_INICIAL = 'Informe um valor inicial igual ou maior que zero'
const MENSAGEM_VALOR = 'Informe um valor maior que zero'
const MENSAGEM_CONTADO = 'Informe o valor contado em dinheiro, igual ou maior que zero'
const MENSAGEM_DESCRICAO = 'Informe a descrição'
const MENSAGEM_DATA = 'Informe a data no formato AAAA-MM-DD'

export class AbrirCaixaDto {
  @Max(MAXIMO, { message: MENSAGEM_VALOR_INICIAL })
  @Min(0, { message: MENSAGEM_VALOR_INICIAL })
  @IsInt({ message: MENSAGEM_VALOR_INICIAL })
  openingAmount!: number
}

export type TipoManual = 'entry' | 'withdrawal'

/** Entrada ou saída manual, em centavos. */
export class MovimentacaoDeCaixaDto {
  @IsIn(['entry', 'withdrawal'], { message: 'Escolha entrada ou saída' })
  type!: TipoManual

  @Max(MAXIMO, { message: MENSAGEM_VALOR })
  @Min(1, { message: MENSAGEM_VALOR })
  @IsInt({ message: MENSAGEM_VALOR })
  amount!: number

  @MaxLength(200, { message: 'Use no máximo 200 caracteres' })
  @Matches(/\S/, { message: MENSAGEM_DESCRICAO })
  @IsString({ message: MENSAGEM_DESCRICAO })
  description!: string
}

export class FecharCaixaDto {
  @Max(MAXIMO, { message: MENSAGEM_CONTADO })
  @Min(0, { message: MENSAGEM_CONTADO })
  @IsInt({ message: MENSAGEM_CONTADO })
  countedAmount!: number
}

/** Dias de abertura no fuso da loja (SPEC-007, "Fuso"). */
export class FiltroDeSessoesDto {
  @FiltroOpcional()
  // O formato e uma data que existe (2026-02-30 não passa), para o banco não receber lixo
  @IsISO8601({ strict: true }, { message: MENSAGEM_DATA })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: MENSAGEM_DATA })
  from?: string

  @FiltroOpcional()
  // O formato e uma data que existe (2026-02-30 não passa), para o banco não receber lixo
  @IsISO8601({ strict: true }, { message: MENSAGEM_DATA })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: MENSAGEM_DATA })
  to?: string
}
