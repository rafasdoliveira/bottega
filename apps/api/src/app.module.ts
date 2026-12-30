import { Module } from '@nestjs/common'
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core'
import { JwtModule } from '@nestjs/jwt'

import { AuthModule } from './auth/auth.module.js'
import { CashSessionsModule } from './cash-sessions/cash-sessions.module.js'
import { CategoriesModule } from './categories/categories.module.js'
import { TokenDeAcessoGuard } from './common/auth/token-de-acesso.guard.js'
import { API_CONFIG, type ApiConfig, ConfigModule } from './common/config/config.js'
import { DatabaseModule } from './common/database/database.js'
import { HealthController } from './common/health/health.controller.js'
import { TenantContextInterceptor } from './common/tenant/tenant-context.interceptor.js'
import { ProductsModule } from './products/products.module.js'
import { SalesModule } from './sales/sales.module.js'
import { StockModule } from './stock/stock.module.js'
import { StoresModule } from './stores/stores.module.js'
import { UsersModule } from './users/users.module.js'

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    JwtModule.registerAsync({
      global: true,
      inject: [API_CONFIG],
      useFactory: (config: ApiConfig) => ({
        secret: config.jwtSecret,
        signOptions: { algorithm: 'HS256' },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
    AuthModule,
    CashSessionsModule,
    CategoriesModule,
    ProductsModule,
    SalesModule,
    StockModule,
    StoresModule,
    UsersModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: TokenDeAcessoGuard },
    { provide: APP_INTERCEPTOR, useClass: TenantContextInterceptor },
  ],
})
export class AppModule {}
