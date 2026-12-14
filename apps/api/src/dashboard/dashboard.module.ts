import { Module } from '@nestjs/common';
import { ExchangeRatesModule } from '../exchange-rates/exchange-rates.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [ExchangeRatesModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
