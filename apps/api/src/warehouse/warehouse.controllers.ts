import { Body, Controller, Post } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import {
  IdempotencyKey,
  IdempotencyRequest,
} from '../common/idempotency/idempotency-key.decorator';
import { DocumentView } from '../documents/document.mapper';
import { ExpensesService } from './expenses.service';
import { PackOpeningsService } from './pack-openings.service';
import { PurchaseReturnsService } from './purchase-returns.service';
import { PurchasesService } from './purchases.service';
import { TransfersService } from './transfers.service';
import {
  ExpenseInput,
  PackOpeningInput,
  PurchaseInput,
  PurchaseReturnInput,
  TransferInput,
  WriteOffInput,
} from './warehouse.dto';
import { WriteOffsService } from './write-offs.service';

// Har hujjat yaratuvchi POST `Idempotency-Key` sarlavhasini talab qiladi (ADR-019 qoida 5).

@Controller('purchases')
export class PurchasesController {
  constructor(private readonly purchases: PurchasesService) {}

  @Post()
  @RequirePermission('purchase.create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: PurchaseInput,
    @IdempotencyKey() idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.purchases.create(user, body, idem);
  }
}

@Controller('purchase-returns')
export class PurchaseReturnsController {
  constructor(private readonly returns: PurchaseReturnsService) {}

  @Post()
  @RequirePermission('purchase.return')
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: PurchaseReturnInput,
    @IdempotencyKey() idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.returns.create(user, body, idem);
  }
}

@Controller('pack-openings')
export class PackOpeningsController {
  constructor(private readonly packOpenings: PackOpeningsService) {}

  @Post()
  @RequirePermission('pack.open')
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: PackOpeningInput,
    @IdempotencyKey() idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.packOpenings.create(user, body, idem);
  }
}

@Controller('transfers')
export class TransfersController {
  constructor(private readonly transfers: TransfersService) {}

  @Post()
  @RequirePermission('transfer.create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: TransferInput,
    @IdempotencyKey() idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.transfers.create(user, body, idem);
  }
}

@Controller('write-offs')
export class WriteOffsController {
  constructor(private readonly writeOffs: WriteOffsService) {}

  @Post()
  @RequirePermission('writeoff.create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: WriteOffInput,
    @IdempotencyKey() idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.writeOffs.create(user, body, idem);
  }
}

@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Post()
  @RequirePermission('expense.create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: ExpenseInput,
    @IdempotencyKey() idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.expenses.create(user, body, idem);
  }
}
