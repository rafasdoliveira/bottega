import { Type } from 'class-transformer'
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator'

import { PodeFaltar } from '../../common/validacao/opcional.js'

// Centavos e milésimos ficam abaixo do maior inteiro exato do JavaScript (ADR-009)
export const MAXIMO = 1_000_000_000_000
const MENSAGEM_ITENS = 'Adicione produtos para iniciar a venda'
const MENSAGEM_MUITOS_ITENS = 'Use no máximo 200 itens por venda'
const MENSAGEM_PRODUTO = 'Escolha um produto válido'
const MENSAGEM_QUANTIDADE = 'Informe uma quantidade maior que zero'
const MENSAGEM_DESCONTO = 'Informe um desconto válido, em percentual ou em valor'
const MENSAGEM_PAGAMENTOS = 'Informe os pagamentos da venda'
const MENSAGEM_MUITOS_PAGAMENTOS = 'Use no máximo 20 pagamentos por venda'
const MENSAGEM_VALOR = 'Informe um valor maior que zero'

export const FORMAS_DE_PAGAMENTO = ['cash', 'pix', 'credit_card', 'debit_card'] as const
export type FormaDePagamento = (typeof FORMAS_DE_PAGAMENTO)[number]

/** Quantidade em milésimos da unidade; o preço vem sempre do cadastro. */
export class ItemDaVendaDto {
  @IsUUID('all', { message: MENSAGEM_PRODUTO })
  productId!: string

  @Max(MAXIMO, { message: MENSAGEM_QUANTIDADE })
  @Min(1, { message: MENSAGEM_QUANTIDADE })
  @IsInt({ message: MENSAGEM_QUANTIDADE })
  quantity!: number
}

/** `percent` em pontos inteiros (10 = 10%) e `amount` em centavos, sobre o subtotal da venda. */
export class DescontoDto {
  @IsIn(['percent', 'amount'], { message: MENSAGEM_DESCONTO })
  type!: 'percent' | 'amount'

  @Max(MAXIMO, { message: MENSAGEM_DESCONTO })
  @Min(0, { message: MENSAGEM_DESCONTO })
  @IsInt({ message: MENSAGEM_DESCONTO })
  value!: number
}

/** Valor em centavos; no dinheiro, o valor recebido: a API calcula o aplicado e o troco. */
export class PagamentoDto {
  @IsIn(FORMAS_DE_PAGAMENTO, { message: 'Escolha uma forma de pagamento válida' })
  method!: FormaDePagamento

  @Max(MAXIMO, { message: MENSAGEM_VALOR })
  @Min(1, { message: MENSAGEM_VALOR })
  @IsInt({ message: MENSAGEM_VALOR })
  amount!: number
}

export type Desconto = DescontoDto
export type Pagamento = PagamentoDto

export class RegistrarVendaDto {
  @Type(() => ItemDaVendaDto)
  @ValidateNested({ each: true, message: MENSAGEM_ITENS })
  // O ValidateNested aceita uma lista no lugar do objeto
  @IsObject({ each: true, message: MENSAGEM_ITENS })
  @ArrayMaxSize(200, { message: MENSAGEM_MUITOS_ITENS })
  @ArrayMinSize(1, { message: MENSAGEM_ITENS })
  @IsArray({ message: MENSAGEM_ITENS })
  items!: ItemDaVendaDto[]

  @PodeFaltar()
  @Type(() => DescontoDto)
  @ValidateNested({ message: MENSAGEM_DESCONTO })
  @IsObject({ message: MENSAGEM_DESCONTO })
  discount?: DescontoDto

  // Lista vazia vale na venda de total zero (desconto de 100% do administrador)
  @Type(() => PagamentoDto)
  @ValidateNested({ each: true, message: MENSAGEM_PAGAMENTOS })
  @IsObject({ each: true, message: MENSAGEM_PAGAMENTOS })
  @ArrayUnique(
    // Só o dinheiro não repete: o troco sai de um valor recebido único
    (pagamento: PagamentoDto | null) => (pagamento?.method === 'cash' ? 'cash' : pagamento),
    { message: 'Informe o dinheiro em um único pagamento' },
  )
  @ArrayMaxSize(20, { message: MENSAGEM_MUITOS_PAGAMENTOS })
  @IsArray({ message: MENSAGEM_PAGAMENTOS })
  payments!: PagamentoDto[]
}
