import { SetMetadata } from '@nestjs/common'

export const REQUER_LOJA = 'requerLoja'

export const RequerLoja = () => SetMetadata(REQUER_LOJA, true)
