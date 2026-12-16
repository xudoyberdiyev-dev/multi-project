import { Module } from '@nestjs/common';
import { ExchangeRatesModule } from '../exchange-rates/exchange-rates.module';
import { StockModule } from '../stock/stock.module';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { LedgerService } from './ledger.service';

@Module({
  imports: [StockModule, ExchangeRatesModule],
  controllers: [DocumentsController],
  providers: [DocumentsService, LedgerService],
  exports: [DocumentsService, LedgerService],
})
export class DocumentsModule {}
