import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module';
import { StockModule } from '../stock/stock.module';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';

@Module({
  imports: [DocumentsModule, StockModule],
  controllers: [ImportsController],
  providers: [ImportsService],
})
export class ImportsModule {}
