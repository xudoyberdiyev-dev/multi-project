import { Body, Controller, Post } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import {
  IdempotencyKey,
  IdempotencyRequest,
} from '../common/idempotency/idempotency-key.decorator';
import { DocumentView } from '../documents/document.mapper';
import { ExchangeInput, SaleReturnInput } from './returns.dto';
import { ReturnsService } from './returns.service';

// Har hujjat yaratuvchi POST `Idempotency-Key` sarlavhasini talab qiladi (ADR-019 qoida 5).
// Bekor qilish — `POST /documents/{id}/cancel`.

@Controller('sale-returns')
export class SaleReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Post()
  @RequirePermission('return.create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: SaleReturnInput,
    @IdempotencyKey() idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.returns.createReturn(user, body, idem);
  }
}

@Controller('exchanges')
export class ExchangesController {
  constructor(private readonly returns: ReturnsService) {}

  @Post()
  @RequirePermission('return.create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: ExchangeInput,
    @IdempotencyKey() idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.returns.createExchange(user, body, idem);
  }
}
