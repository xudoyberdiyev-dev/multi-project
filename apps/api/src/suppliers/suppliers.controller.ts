import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import { Page } from '../common/pagination/cursor';
import { IdParamPipe } from '../common/validation/id-param.pipe';
import { SupplierInput, SupplierListQuery, SupplierPatch } from './supplier.dto';
import { Supplier, SupplierDetail, SuppliersService } from './suppliers.service';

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
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
  ): Promise<SupplierDetail> {
    return this.suppliers.get(user, id);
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
