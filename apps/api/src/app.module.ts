import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { AuditLogsModule } from './audit-logs/audit-logs.module';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { CompanyModule } from './company/company.module';
import { AuditModule } from './common/audit/audit.module';
import { AuthGuard } from './common/auth/auth.guard';
import { IdempotencyModule } from './common/idempotency/idempotency.module';
import { APP_CONFIG, AppConfig } from './config/app-config';
import { ConfigModule } from './config/config.module';
import { CustomersModule } from './customers/customers.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { DocumentsModule } from './documents/documents.module';
import { FilesModule } from './files/files.module';
import { ExchangeRatesModule } from './exchange-rates/exchange-rates.module';
import { HealthController } from './health/health.controller';
import { ImportsModule } from './imports/imports.module';
import { LocationsModule } from './locations/locations.module';
import { MeModule } from './me/me.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.module';
import { PushModule } from './push/push.module';
import { SalesModule } from './sales/sales.module';
import { SettlementsModule } from './settlements/settlements.module';
import { SmsCoreModule } from './sms/sms-core.module';
import { SmsModule } from './sms/sms.module';
import { ReceiptsModule } from './receipts/receipts.module';
import { ReturnsModule } from './returns/returns.module';
import { ReportsModule } from './reports/reports.module';
import { StockModule } from './stock/stock.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { WarehouseModule } from './warehouse/warehouse.module';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    AuditModule,
    IdempotencyModule,
    SmsCoreModule,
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
    SmsModule,
    FilesModule,
    CompanyModule,
    ReportsModule,
    DashboardModule,
    PushModule,
    NotificationsModule,
    ReceiptsModule,
    ImportsModule,
    AuditLogsModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
