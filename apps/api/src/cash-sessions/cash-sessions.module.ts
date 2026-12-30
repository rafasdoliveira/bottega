import { Module } from '@nestjs/common'

import { CashSessionsController } from './cash-sessions.controller.js'
import { CashSessionsRepository } from './cash-sessions.repository.js'
import { CashSessionsService } from './cash-sessions.service.js'

@Module({
  controllers: [CashSessionsController],
  providers: [CashSessionsService, CashSessionsRepository],
  exports: [CashSessionsService],
})
export class CashSessionsModule {}
