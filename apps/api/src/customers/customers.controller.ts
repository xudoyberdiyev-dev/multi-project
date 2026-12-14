import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import { Page } from '../common/pagination/cursor';
import { IdParamPipe } from '../common/validation/id-param.pipe';
import { CustomerInput, CustomerListQuery, CustomerPatch } from './customer.dto';
import { Customer, CustomerDetail, CustomersService } from './customers.service';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @RequirePermission('customer.view')
  list(@CurrentUser() user: AuthUser, @Query() query: CustomerListQuery): Promise<Page<Customer>> {
    return this.customers.list(user, query);
  }

  @Post()
  @RequirePermission('customer.manage')
  create(@CurrentUser() user: AuthUser, @Body() body: CustomerInput): Promise<CustomerDetail> {
    return this.customers.create(user, body);
  }

  @Get(':id')
  @RequirePermission('customer.view')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
  ): Promise<CustomerDetail> {
    return this.customers.get(user, id);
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
