import { Controller, Get } from '@nestjs/common'

import { Publica } from '../auth/sessao.js'

@Publica()
@Controller('health')
export class HealthController {
  @Get()
  check() {
    return { status: 'ok' }
  }
}
