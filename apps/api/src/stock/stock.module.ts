import { Module } from '@nestjs/common';
import { ExchangeRatesModule } from '../exchange-rates/exchange-rates.module';
import { StockController } from './stock.controller';
import { StockQueryService } from './stock-query.service';
import { StockService } from './stock.service';

/** Qoldiq kitobi: yagona yozuvchi (StockService) va o'quvchi (StockQueryService). */
@Module({
  imports: [ExchangeRatesModule],
  controllers: [StockController],
  providers: [StockService, StockQueryService],
  exports: [StockService, StockQueryService],
})
export class StockModule {}
