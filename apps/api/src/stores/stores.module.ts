import { Module } from '@nestjs/common'

import { StoresController } from './stores.controller.js'
import { StoresRepository } from './stores.repository.js'

@Module({
  controllers: [StoresController],
  providers: [StoresRepository],
})
export class StoresModule {}
