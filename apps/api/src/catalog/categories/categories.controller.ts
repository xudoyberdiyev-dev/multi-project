import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../../common/auth/decorators';
import { IdParamPipe } from '../../common/validation/id-param.pipe';
import { CategoryInput, CategoryPatch } from '../dto/catalog.dto';
import { CategoriesService, Category } from './categories.service';

@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @RequirePermission('catalog.view')
  list(@CurrentUser() user: AuthUser): Promise<Category[]> {
    return this.categories.list(user);
  }

  @Post()
  @RequirePermission('catalog.manage')
  create(@CurrentUser() user: AuthUser, @Body() body: CategoryInput): Promise<Category> {
    return this.categories.create(user, body);
  }

  @Patch(':id')
  @RequirePermission('catalog.manage')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Body() body: CategoryPatch,
  ): Promise<Category> {
    return this.categories.update(user, id, body);
  }
}
