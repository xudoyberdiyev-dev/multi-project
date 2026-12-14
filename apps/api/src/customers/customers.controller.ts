import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import { Page, PageQuery } from '../common/pagination/cursor';
import { CounterpartyLedgerEntry, TimelineItem } from '../documents/counterparty.queries';
import { IdParamPipe } from '../common/validation/id-param.pipe';
import { CustomerInput, CustomerListQuery, CustomerPatch } from './customer.dto';
import {
  CustomerCard,
  CustomerDetail,
  CustomerListItem,
  CustomersService,
} from './customers.service';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @RequirePermission('customer.view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: CustomerListQuery,
  ): Promise<Page<CustomerListItem>> {
    return this.customers.list(user, query);
  }

  @Post()
  @RequirePermission('customer.manage')
  create(@CurrentUser() user: AuthUser, @Body() body: CustomerInput): Promise<CustomerDetail> {
    return this.customers.create(user, body);
  }

  @Get(':id')
  @RequirePermission('customer.view')
  get(@CurrentUser() user: AuthUser, @Param('id', IdParamPipe) id: string): Promise<CustomerCard> {
    return this.customers.card(user, id);
  }

  @Get(':id/ledger')
  @RequirePermission('customer.view')
  ledger(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Query() query: PageQuery,
  ): Promise<Page<CounterpartyLedgerEntry>> {
    return this.customers.ledger(user, id, query);
  }

  @Get(':id/timeline')
  @RequirePermission('customer.view')
  timeline(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Query() query: PageQuery,
  ): Promise<Page<TimelineItem>> {
    return this.customers.timeline(user, id, query);
  }

  @Patch(':id')
  @RequirePermission('customer.manage')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Body() body: CustomerPatch,
  ): Promise<CustomerDetail> {
    return this.customers.update(user, id, body);
  }
}
