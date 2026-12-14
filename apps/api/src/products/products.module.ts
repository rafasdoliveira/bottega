import { Module } from '@nestjs/common'

import { CategoriesModule } from '../categories/categories.module.js'
import { ProductsController } from './products.controller.js'
import { ProductsRepository } from './products.repository.js'
import { ProductsService } from './products.service.js'

@Module({
  imports: [CategoriesModule],
  controllers: [ProductsController],
  providers: [ProductsService, ProductsRepository],
  exports: [ProductsService],
})
export class ProductsModule {}
