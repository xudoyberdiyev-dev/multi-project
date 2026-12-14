import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import {
  IdempotencyKey,
  IdempotencyRequest,
} from '../common/idempotency/idempotency-key.decorator';
import { Page } from '../common/pagination/cursor';
import { IdParamPipe } from '../common/validation/id-param.pipe';
import { SalePreview, SaleSummary, SaleView } from './sale.mapper';
import { SaleInput, SaleListQuery } from './sales.dto';
import { SalesService } from './sales.service';

/** Savdo (FR-SAV-01..14). Bekor qilish — `POST /documents/{id}/cancel` (FR-SAV-13). */
@Controller('sales')
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Get()
  @RequirePermission('sale.view')
  list(@CurrentUser() user: AuthUser, @Query() query: SaleListQuery): Promise<Page<SaleSummary>> {
    return this.sales.list(user, query);
  }

  /** Oldindan hisob: hech narsa yozmaydi (ADR-019 qoida 8). */
  @Post('preview')
  @HttpCode(200)
  @RequirePermission('sale.create')
  preview(@CurrentUser() user: AuthUser, @Body() body: SaleInput): Promise<SalePreview> {
    return this.sales.preview(user, body);
  }

  @Post()
  @RequirePermission('sale.create')
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: SaleInput,
    @IdempotencyKey() idem: IdempotencyRequest,
  ): Promise<SaleView> {
    return this.sales.create(user, body, idem);
  }

  @Get(':id')
  @RequirePermission('sale.view')
  get(@CurrentUser() user: AuthUser, @Param('id', IdParamPipe) id: string): Promise<SaleView> {
    return this.sales.get(user, id);
  }
}
