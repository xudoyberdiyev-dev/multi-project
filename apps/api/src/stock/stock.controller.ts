import { Controller, Get, Param, Query } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import { Page } from '../common/pagination/cursor';
import { IdParamPipe } from '../common/validation/id-param.pipe';
import { ProductStockQuery, StockListQuery } from './stock.dto';
import { ProductStock, StockQueryService, StockRow } from './stock-query.service';

@Controller('stock')
export class StockController {
  constructor(private readonly stock: StockQueryService) {}

  @Get()
  @RequirePermission('stock.view')
  list(@CurrentUser() user: AuthUser, @Query() query: StockListQuery): Promise<Page<StockRow>> {
    return this.stock.list(user, query);
  }

  @Get('products/:productId')
  @RequirePermission('stock.view')
  product(
    @CurrentUser() user: AuthUser,
    @Param('productId', IdParamPipe) productId: string,
    @Query() query: ProductStockQuery,
  ): Promise<ProductStock> {
    return this.stock.product(user, productId, query.locationId);
  }
}
