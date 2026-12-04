import { IsBoolean, IsInt, IsTimeZone, Max, Min } from 'class-validator'

import { PodeFaltar } from '../../common/validacao/opcional.js'

const MENSAGEM_DESCONTO = 'Informe um percentual inteiro de 0 a 100'

export class AlterarConfiguracoesDto {
  @PodeFaltar()
  @IsBoolean({ message: 'Informe sim ou não' })
  requireOpenCashSession?: boolean

  @PodeFaltar()
  @IsBoolean({ message: 'Informe sim ou não' })
  allowNegativeStock?: boolean

  @PodeFaltar()
  @IsInt({ message: MENSAGEM_DESCONTO })
  @Min(0, { message: MENSAGEM_DESCONTO })
  @Max(100, { message: MENSAGEM_DESCONTO })
  operatorMaxDiscountPercent?: number

  @PodeFaltar()
  @IsTimeZone({ message: 'Fuso horário inválido' })
  timezone?: string
}
