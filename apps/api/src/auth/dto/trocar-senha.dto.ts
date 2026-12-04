import { IsNotEmpty, IsString, MaxLength, ValidateBy } from 'class-validator'

import { atendePoliticaDeSenha, MENSAGEM_POLITICA_DE_SENHA } from '../../common/senha/senha.js'

export class TrocarSenhaDto {
  @MaxLength(128, { message: 'Use no máximo 128 caracteres' })
  @IsString({ message: 'Informe a senha atual' })
  @IsNotEmpty({ message: 'Informe a senha atual' })
  currentPassword!: string

  // O hash do argon2 sobre uma entrada enorme custa CPU: a senha tem limite de tamanho
  @MaxLength(128, { message: 'Use no máximo 128 caracteres' })
  @ValidateBy(
    {
      name: 'politicaDeSenha',
      validator: { validate: (valor) => typeof valor === 'string' && atendePoliticaDeSenha(valor) },
    },
    { message: MENSAGEM_POLITICA_DE_SENHA },
  )
  newPassword!: string
}
