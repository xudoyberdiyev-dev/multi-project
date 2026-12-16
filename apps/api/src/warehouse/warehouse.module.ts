import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module';
import { StockModule } from '../stock/stock.module';
import { ExpensesService } from './expenses.service';
import { PackOpeningsService } from './pack-openings.service';
import { PurchasesService } from './purchases.service';
import { TransfersService } from './transfers.service';
import {
  ExpensesController,
  PackOpeningsController,
  PurchasesController,
  TransfersController,
  WriteOffsController,
} from './warehouse.controllers';
import { WriteOffsService } from './write-offs.service';

/** Ombor hujjatlari: kirim, qadoq ochish, ko'chirish, brak, xarajat. */
@Module({
  imports: [DocumentsModule, StockModule],
  controllers: [
    PurchasesController,
    PackOpeningsController,
    TransfersController,
    WriteOffsController,
    ExpensesController,
  ],
  providers: [
    PurchasesService,
    PackOpeningsService,
    TransfersService,
    WriteOffsService,
    ExpensesService,
  ],
})
export class WarehouseModule {}
