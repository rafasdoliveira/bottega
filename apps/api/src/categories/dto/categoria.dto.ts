import { IsString, Matches, MaxLength } from 'class-validator'

const MENSAGEM_NOME = 'Informe o nome da categoria'

export class CategoriaDto {
  // O class-validator informa primeiro a regra do decorator mais de baixo: a falta do nome vence o tamanho
  @MaxLength(60, { message: 'Use no máximo 60 caracteres' })
  @Matches(/\S/, { message: MENSAGEM_NOME })
  @IsString({ message: MENSAGEM_NOME })
  name!: string
}
