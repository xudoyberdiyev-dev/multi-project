import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module';
import { SalesModule } from '../sales/sales.module';
import { StockModule } from '../stock/stock.module';
import { ExchangesController, SaleReturnsController } from './returns.controllers';
import { ReturnsService } from './returns.service';

/** Qaytarish va almashtirish (FR-QAY-01..05, -07). */
@Module({
  imports: [DocumentsModule, StockModule, SalesModule],
  controllers: [SaleReturnsController, ExchangesController],
  providers: [ReturnsService],
})
export class ReturnsModule {}
