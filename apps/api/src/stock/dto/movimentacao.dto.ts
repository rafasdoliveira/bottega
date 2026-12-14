import { IsInt, IsString, IsUUID, Matches, Max, MaxLength, Min, NotEquals } from 'class-validator'

const MENSAGEM_PRODUTO = 'Escolha um produto válido'
const MENSAGEM_QUANTIDADE_DA_ENTRADA = 'Informe uma quantidade maior que zero'
const MENSAGEM_QUANTIDADE_DO_AJUSTE = 'Informe uma quantidade diferente de zero'
const MENSAGEM_CUSTO = 'Informe um custo total igual ou maior que zero'
const MENSAGEM_MOTIVO = 'Informe o motivo do ajuste'
// Centavos e milésimos ficam abaixo do maior inteiro exato do JavaScript (ADR-009)
const MAXIMO = 1_000_000_000_000

/** Quantidade em milésimos da unidade e custo total em centavos (ADR-009). */
export class EntradaDeEstoqueDto {
  @IsUUID('all', { message: MENSAGEM_PRODUTO })
  productId!: string

  @Max(MAXIMO, { message: MENSAGEM_QUANTIDADE_DA_ENTRADA })
  @Min(1, { message: MENSAGEM_QUANTIDADE_DA_ENTRADA })
  @IsInt({ message: MENSAGEM_QUANTIDADE_DA_ENTRADA })
  quantity!: number

  @Max(MAXIMO, { message: MENSAGEM_CUSTO })
  @Min(0, { message: MENSAGEM_CUSTO })
  @IsInt({ message: MENSAGEM_CUSTO })
  totalCost!: number
}

/** Quantidade com sinal, em milésimos da unidade: negativa tira do saldo. */
export class AjusteDeEstoqueDto {
  @IsUUID('all', { message: MENSAGEM_PRODUTO })
  productId!: string

  @NotEquals(0, { message: MENSAGEM_QUANTIDADE_DO_AJUSTE })
  @Max(MAXIMO, { message: MENSAGEM_QUANTIDADE_DO_AJUSTE })
  @Min(-MAXIMO, { message: MENSAGEM_QUANTIDADE_DO_AJUSTE })
  @IsInt({ message: MENSAGEM_QUANTIDADE_DO_AJUSTE })
  quantity!: number

  @MaxLength(200, { message: 'Use no máximo 200 caracteres' })
  @Matches(/\S/, { message: MENSAGEM_MOTIVO })
  @IsString({ message: MENSAGEM_MOTIVO })
  reason!: string
}
