import { Module } from '@nestjs/common'

import { CashSessionsModule } from '../cash-sessions/cash-sessions.module.js'
import { ProductsModule } from '../products/products.module.js'
import { StockModule } from '../stock/stock.module.js'
import { SalesController } from './sales.controller.js'
import { SalesRepository } from './sales.repository.js'
import { SalesService } from './sales.service.js'

@Module({
  imports: [CashSessionsModule, ProductsModule, StockModule],
  controllers: [SalesController],
  providers: [SalesService, SalesRepository],
})
export class SalesModule {}
