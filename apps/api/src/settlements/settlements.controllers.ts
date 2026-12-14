import { Body, Controller, Post } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import {
  IdempotencyKey,
  IdempotencyRequest,
} from '../common/idempotency/idempotency-key.decorator';
import { DocumentView } from '../documents/document.mapper';
import { CustomerPaymentInput, DebtAdjustmentInput, SupplierPaymentInput } from './settlements.dto';
import { SettlementsService } from './settlements.service';

// Har hujjat yaratuvchi POST `Idempotency-Key` sarlavhasini talab qiladi (ADR-019 qoida 5).
// Bekor qilish — `POST /documents/{id}/cancel` (FR-MIJ-08).

@Controller('customer-payments')
export class CustomerPaymentsController {
  constructor(private readonly settlements: SettlementsService) {}

  @Post()
  @RequirePermission('payment.receive')
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: CustomerPaymentInput,
    @IdempotencyKey() idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.settlements.receive(user, body, idem);
  }
}

@Controller('debt-adjustments')
export class DebtAdjustmentsController {
  constructor(private readonly settlements: SettlementsService) {}

  @Post()
  @RequirePermission('debt.adjust')
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: DebtAdjustmentInput,
    @IdempotencyKey() idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.settlements.adjust(user, body, idem);
  }
}

@Controller('supplier-payments')
export class SupplierPaymentsController {
  constructor(private readonly settlements: SettlementsService) {}

  @Post()
  @RequirePermission('supplier.pay')
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: SupplierPaymentInput,
    @IdempotencyKey() idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.settlements.pay(user, body, idem);
  }
}
