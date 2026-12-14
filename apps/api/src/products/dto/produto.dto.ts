import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator'

import type { Unidade } from '../../common/formatacao/formatacao.js'
import { FiltroOpcional, PodeFaltar } from '../../common/validacao/opcional.js'

export const UNIDADES: Unidade[] = ['un', 'kg', 'L', 'm']
export type StatusDoProduto = 'active' | 'inactive'

const MENSAGEM_NOME = 'Informe o nome do produto'
const MENSAGEM_PRECO = 'Informe um preço de venda igual ou maior que zero'
const MENSAGEM_UNIDADE = 'Escolha a unidade: un, kg, L ou m'
const MENSAGEM_MINIMO = 'Informe um estoque mínimo igual ou maior que zero'
const MENSAGEM_CATEGORIA = 'Escolha uma categoria válida'
const MENSAGEM_STATUS = 'Escolha ativo ou inativo'
// Centavos e milésimos ficam abaixo do maior inteiro exato do JavaScript (ADR-009)
const MAXIMO = 1_000_000_000_000

export class CriarProdutoDto {
  // O class-validator informa primeiro a regra do decorator mais de baixo: a falta do nome vence o tamanho
  @MaxLength(120, { message: 'Use no máximo 120 caracteres' })
  @Matches(/\S/, { message: MENSAGEM_NOME })
  @IsString({ message: MENSAGEM_NOME })
  name!: string

  @IsOptional()
  @MaxLength(40, { message: 'Use no máximo 40 caracteres' })
  @IsString({ message: 'SKU inválido' })
  sku?: string | null

  @IsOptional()
  @MaxLength(50, { message: 'Use no máximo 50 caracteres' })
  @IsString({ message: 'Código de barras inválido' })
  barcode?: string | null

  @IsIn(UNIDADES, { message: MENSAGEM_UNIDADE })
  unit!: Unidade

  @Max(MAXIMO, { message: MENSAGEM_PRECO })
  @Min(0, { message: MENSAGEM_PRECO })
  @IsInt({ message: MENSAGEM_PRECO })
  salePrice!: number

  @IsOptional()
  @IsUUID('all', { message: MENSAGEM_CATEGORIA })
  categoryId?: string | null

  @PodeFaltar()
  @Max(MAXIMO, { message: MENSAGEM_MINIMO })
  @Min(0, { message: MENSAGEM_MINIMO })
  @IsInt({ message: MENSAGEM_MINIMO })
  minStock?: number
}

export class AlterarProdutoDto {
  @PodeFaltar()
  @MaxLength(120, { message: 'Use no máximo 120 caracteres' })
  @Matches(/\S/, { message: MENSAGEM_NOME })
  @IsString({ message: MENSAGEM_NOME })
  name?: string

  @PodeFaltar()
  @MaxLength(40, { message: 'Use no máximo 40 caracteres' })
  @Matches(/\S/, { message: 'Informe o SKU' })
  @IsString({ message: 'Informe o SKU' })
  sku?: string

  @IsOptional()
  @MaxLength(50, { message: 'Use no máximo 50 caracteres' })
  @IsString({ message: 'Código de barras inválido' })
  barcode?: string | null

  @PodeFaltar()
  @IsIn(UNIDADES, { message: MENSAGEM_UNIDADE })
  unit?: Unidade

  @PodeFaltar()
  @Max(MAXIMO, { message: MENSAGEM_PRECO })
  @Min(0, { message: MENSAGEM_PRECO })
  @IsInt({ message: MENSAGEM_PRECO })
  salePrice?: number

  @IsOptional()
  @IsUUID('all', { message: MENSAGEM_CATEGORIA })
  categoryId?: string | null

  @PodeFaltar()
  @IsIn(['active', 'inactive'], { message: MENSAGEM_STATUS })
  status?: StatusDoProduto

  @PodeFaltar()
  @Max(MAXIMO, { message: MENSAGEM_MINIMO })
  @Min(0, { message: MENSAGEM_MINIMO })
  @IsInt({ message: MENSAGEM_MINIMO })
  minStock?: number
}

export class FiltroDeProdutosDto {
  @FiltroOpcional()
  @MaxLength(120, { message: 'Use no máximo 120 caracteres' })
  @IsString({ message: 'Busca inválida' })
  search?: string

  @FiltroOpcional()
  @IsIn(['active', 'inactive'], { message: MENSAGEM_STATUS })
  status?: StatusDoProduto

  @FiltroOpcional()
  @IsUUID('all', { message: MENSAGEM_CATEGORIA })
  categoryId?: string
}
