import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import { Page, PageQuery } from '../common/pagination/cursor';
import { CounterpartyLedgerEntry, TimelineItem } from '../documents/counterparty.queries';
import { IdParamPipe } from '../common/validation/id-param.pipe';
import { SupplierInput, SupplierListQuery, SupplierPatch } from './supplier.dto';
import { Supplier, SupplierCard, SupplierDetail, SuppliersService } from './suppliers.service';

@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Get()
  @RequirePermission('supplier.view')
  list(@CurrentUser() user: AuthUser, @Query() query: SupplierListQuery): Promise<Page<Supplier>> {
    return this.suppliers.list(user, query);
  }

  @Post()
  @RequirePermission('supplier.manage')
  create(@CurrentUser() user: AuthUser, @Body() body: SupplierInput): Promise<SupplierDetail> {
    return this.suppliers.create(user, body);
  }

  @Get(':id')
  @RequirePermission('supplier.view')
  get(@CurrentUser() user: AuthUser, @Param('id', IdParamPipe) id: string): Promise<SupplierCard> {
    return this.suppliers.card(user, id);
  }

  @Get(':id/ledger')
  @RequirePermission('supplier.view')
  ledger(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Query() query: PageQuery,
  ): Promise<Page<CounterpartyLedgerEntry>> {
    return this.suppliers.ledger(user, id, query);
  }

  @Get(':id/timeline')
  @RequirePermission('supplier.view')
  timeline(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Query() query: PageQuery,
  ): Promise<Page<TimelineItem>> {
    return this.suppliers.timeline(user, id, query);
  }

  @Patch(':id')
  @RequirePermission('supplier.manage')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Body() body: SupplierPatch,
  ): Promise<SupplierDetail> {
    return this.suppliers.update(user, id, body);
  }
}
