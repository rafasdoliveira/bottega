import {
  ArrayUnique,
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator'

import type { Papel } from '../../common/auth/sessao.js'

const PAPEIS: Papel[] = ['admin', 'operator']
const MENSAGEM_PAPEL = 'Escolha administrador ou operador'
const MENSAGEM_LOJAS = 'Escolha lojas válidas'

export class CriarUsuarioDto {
  // O class-validator informa primeiro a regra do decorator mais de baixo: a falta do nome vence o tamanho
  @MaxLength(120, { message: 'Use no máximo 120 caracteres' })
  @Matches(/\S/, { message: 'Informe o nome' })
  @IsString({ message: 'Informe o nome' })
  name!: string

  @IsEmail({}, { message: 'Informe um e-mail válido' })
  email!: string

  @IsIn(PAPEIS, { message: MENSAGEM_PAPEL })
  role!: Papel

  @IsOptional()
  @IsArray({ message: MENSAGEM_LOJAS })
  @ArrayUnique({ message: MENSAGEM_LOJAS })
  @IsUUID('all', { each: true, message: MENSAGEM_LOJAS })
  storeIds?: string[]
}

export class AlterarUsuarioDto {
  @IsOptional()
  @IsIn(PAPEIS, { message: MENSAGEM_PAPEL })
  role?: Papel

  @IsOptional()
  @IsIn(['active', 'inactive'], { message: 'Escolha ativo ou inativo' })
  status?: 'active' | 'inactive'

  @IsOptional()
  @IsArray({ message: MENSAGEM_LOJAS })
  @ArrayUnique({ message: MENSAGEM_LOJAS })
  @IsUUID('all', { each: true, message: MENSAGEM_LOJAS })
  storeIds?: string[]
}
