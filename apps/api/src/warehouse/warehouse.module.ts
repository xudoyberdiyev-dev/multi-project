import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module';
import { StockModule } from '../stock/stock.module';
import { ExpensesService } from './expenses.service';
import { PackOpeningsService } from './pack-openings.service';
import { PurchaseReturnsService } from './purchase-returns.service';
import { PurchasesService } from './purchases.service';
import { TransfersService } from './transfers.service';
import {
  ExpensesController,
  PackOpeningsController,
  PurchaseReturnsController,
  PurchasesController,
  TransfersController,
  WriteOffsController,
} from './warehouse.controllers';
import { WriteOffsService } from './write-offs.service';

/** Ombor hujjatlari: kirim, yetkazib beruvchiga qaytarish, qadoq ochish, ko'chirish, brak, xarajat. */
@Module({
  imports: [DocumentsModule, StockModule],
  controllers: [
    PurchasesController,
    PurchaseReturnsController,
    PackOpeningsController,
    TransfersController,
    WriteOffsController,
    ExpensesController,
  ],
  providers: [
    PurchasesService,
    PurchaseReturnsService,
    PackOpeningsService,
    TransfersService,
    WriteOffsService,
    ExpensesService,
  ],
})
export class WarehouseModule {}
