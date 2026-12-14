import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { AuditModule } from './common/audit/audit.module';
import { AuthGuard } from './common/auth/auth.guard';
import { IdempotencyModule } from './common/idempotency/idempotency.module';
import { APP_CONFIG, AppConfig } from './config/app-config';
import { ConfigModule } from './config/config.module';
import { CustomersModule } from './customers/customers.module';
import { DocumentsModule } from './documents/documents.module';
import { ExchangeRatesModule } from './exchange-rates/exchange-rates.module';
import { HealthController } from './health/health.controller';
import { LocationsModule } from './locations/locations.module';
import { MeModule } from './me/me.module';
import { PrismaModule } from './prisma/prisma.module';
import { SalesModule } from './sales/sales.module';
import { SettlementsModule } from './settlements/settlements.module';
import { ReturnsModule } from './returns/returns.module';
import { StockModule } from './stock/stock.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { WarehouseModule } from './warehouse/warehouse.module';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    AuditModule,
    IdempotencyModule,
    ScheduleModule.forRoot(),
    JwtModule.registerAsync({
      global: true,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        secret: config.jwtAccessSecret,
        signOptions: { algorithm: 'HS256', expiresIn: config.accessTokenTtlSec },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
    AuthModule,
    MeModule,
    CatalogModule,
    LocationsModule,
    ExchangeRatesModule,
    SuppliersModule,
    StockModule,
    DocumentsModule,
    WarehouseModule,
    CustomersModule,
    SalesModule,
    SettlementsModule,
    ReturnsModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
