import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../../common/auth/decorators';
import { Page } from '../../common/pagination/cursor';
import { IdParamPipe } from '../../common/validation/id-param.pipe';
import {
  ProductInput,
  ProductListQuery,
  ProductPatch,
  ProductPricesInput,
} from '../dto/product.dto';
import { Product } from './product.mapper';
import { BarcodeLookup, ProductsService } from './products.service';

@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @RequirePermission('catalog.view')
  list(@CurrentUser() user: AuthUser, @Query() query: ProductListQuery): Promise<Page<Product>> {
    return this.products.list(user, query);
  }

  /** Skaner uchun aniq qidiruv (docs/sprint-6.md): 404 — topilmadi, 400 — kod noto'g'ri. */
  @Get('barcode/:code')
  @RequirePermission('catalog.view')
  byBarcode(@CurrentUser() user: AuthUser, @Param('code') code: string): Promise<BarcodeLookup> {
    return this.products.findByBarcode(user, code);
  }

  @Post()
  @RequirePermission('catalog.manage')
  create(@CurrentUser() user: AuthUser, @Body() body: ProductInput): Promise<Product> {
    return this.products.create(user, body);
  }

  @Get(':id')
  @RequirePermission('catalog.view')
  get(@CurrentUser() user: AuthUser, @Param('id', IdParamPipe) id: string): Promise<Product> {
    return this.products.get(user, id);
  }

  @Patch(':id')
  @RequirePermission('catalog.manage')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Body() body: ProductPatch,
  ): Promise<Product> {
    return this.products.update(user, id, body);
  }

  @Put(':id/prices')
  @RequirePermission('price.manage')
  setPrices(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Body() body: ProductPricesInput,
  ): Promise<Product> {
    return this.products.setPrices(user, id, body);
  }
}
