import { IsOptional, IsString, Matches, MaxLength } from 'class-validator'

import { IsCnpj } from '../../common/validacao/cnpj.js'
import { PodeFaltar } from '../../common/validacao/opcional.js'

const MENSAGEM_NOME = 'Informe o nome da loja'
const MENSAGEM_CNPJ = 'CNPJ inválido'

export class CriarLojaDto {
  // O class-validator informa primeiro a regra do decorator mais de baixo: a falta do nome vence o tamanho
  @MaxLength(120, { message: 'Use no máximo 120 caracteres' })
  @Matches(/\S/, { message: MENSAGEM_NOME })
  @IsString({ message: MENSAGEM_NOME })
  name!: string

  @IsOptional()
  @IsCnpj({ message: MENSAGEM_CNPJ })
  cnpj?: string | null

  @IsOptional()
  @IsString({ message: 'Endereço inválido' })
  @MaxLength(300, { message: 'Use no máximo 300 caracteres' })
  address?: string | null

  @IsOptional()
  @IsString({ message: 'Telefone inválido' })
  @MaxLength(30, { message: 'Use no máximo 30 caracteres' })
  phone?: string | null
}

export class AlterarLojaDto {
  @PodeFaltar()
  // O class-validator informa primeiro a regra do decorator mais de baixo: a falta do nome vence o tamanho
  @MaxLength(120, { message: 'Use no máximo 120 caracteres' })
  @Matches(/\S/, { message: MENSAGEM_NOME })
  @IsString({ message: MENSAGEM_NOME })
  name?: string

  @IsOptional()
  @IsCnpj({ message: MENSAGEM_CNPJ })
  cnpj?: string | null

  @IsOptional()
  @IsString({ message: 'Endereço inválido' })
  @MaxLength(300, { message: 'Use no máximo 300 caracteres' })
  address?: string | null

  @IsOptional()
  @IsString({ message: 'Telefone inválido' })
  @MaxLength(30, { message: 'Use no máximo 30 caracteres' })
  phone?: string | null
}
