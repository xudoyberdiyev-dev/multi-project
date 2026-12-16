import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../../common/auth/decorators';
import { IdParamPipe } from '../../common/validation/id-param.pipe';
import { AttributeInput, AttributePatch } from '../dto/catalog.dto';
import { Attribute, AttributesService } from './attributes.service';

@Controller()
export class AttributesController {
  constructor(private readonly attributes: AttributesService) {}

  @Get('categories/:id/attributes')
  @RequirePermission('catalog.view')
  list(@CurrentUser() user: AuthUser, @Param('id', IdParamPipe) id: string): Promise<Attribute[]> {
    return this.attributes.list(user, id);
  }

  @Post('categories/:id/attributes')
  @RequirePermission('catalog.manage')
  create(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Body() body: AttributeInput,
  ): Promise<Attribute> {
    return this.attributes.create(user, id, body);
  }

  @Patch('attributes/:id')
  @RequirePermission('catalog.manage')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Body() body: AttributePatch,
  ): Promise<Attribute> {
    return this.attributes.update(user, id, body);
  }
}
