import { Module } from '@nestjs/common';
import { StockModule } from '../stock/stock.module';
import { AttributesController } from './attributes/attributes.controller';
import { AttributesService } from './attributes/attributes.service';
import { BrandsController } from './brands/brands.controller';
import { BrandsService } from './brands/brands.service';
import { CategoriesController } from './categories/categories.controller';
import { CategoriesService } from './categories/categories.service';
import { PackConfigsController } from './pack-configs/pack-configs.controller';
import { PackConfigsService } from './pack-configs/pack-configs.service';
import { ProductsController } from './products/products.controller';
import { ProductsService } from './products/products.service';

@Module({
  imports: [StockModule],
  controllers: [
    CategoriesController,
    AttributesController,
    BrandsController,
    PackConfigsController,
    ProductsController,
  ],
  providers: [
    CategoriesService,
    AttributesService,
    BrandsService,
    PackConfigsService,
    ProductsService,
  ],
  exports: [ProductsService],
})
export class CatalogModule {}
