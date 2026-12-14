import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module';
import {
  CustomerPaymentsController,
  DebtAdjustmentsController,
  SupplierPaymentsController,
} from './settlements.controllers';
import { SettlementsService } from './settlements.service';

/** Hisob-kitob: mijozdan to'lov, qarz tuzatish, yetkazib beruvchiga to'lov. */
@Module({
  imports: [DocumentsModule],
  controllers: [CustomerPaymentsController, DebtAdjustmentsController, SupplierPaymentsController],
  providers: [SettlementsService],
})
export class SettlementsModule {}
