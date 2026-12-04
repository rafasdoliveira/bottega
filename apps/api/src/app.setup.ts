import { type INestApplication, ValidationPipe } from '@nestjs/common'
import cookieParser from 'cookie-parser'

import { erroDeValidacao, FiltroDeErros } from './common/errors/filtro-de-erros.js'

export function configurarApp(app: INestApplication) {
  app.use(cookieParser())
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, exceptionFactory: erroDeValidacao }))
  app.useGlobalFilters(new FiltroDeErros())
}
