import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../../common/auth/decorators';
import { IdParamPipe } from '../../common/validation/id-param.pipe';
import { BrandInput } from '../dto/catalog.dto';
import { Brand, BrandsService } from './brands.service';

@Controller('brands')
export class BrandsController {
  constructor(private readonly brands: BrandsService) {}

  @Get()
  @RequirePermission('catalog.view')
  list(@CurrentUser() user: AuthUser): Promise<Brand[]> {
    return this.brands.list(user);
  }

  @Post()
  @RequirePermission('catalog.manage')
  create(@CurrentUser() user: AuthUser, @Body() body: BrandInput): Promise<Brand> {
    return this.brands.create(user, body);
  }

  @Patch(':id')
  @RequirePermission('catalog.manage')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Body() body: BrandInput,
  ): Promise<Brand> {
    return this.brands.update(user, id, body);
  }
}
