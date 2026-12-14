import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module';
import { StockModule } from '../stock/stock.module';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';

/** Savdo: ulgurji va chakana, yarim qadoq, chegirma, to'lov, avans, qarz. */
@Module({
  imports: [DocumentsModule, StockModule],
  controllers: [SalesController],
  providers: [SalesService],
  exports: [SalesService],
})
export class SalesModule {}
