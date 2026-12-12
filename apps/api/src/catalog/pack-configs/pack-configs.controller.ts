import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../../common/auth/decorators';
import { IdParamPipe } from '../../common/validation/id-param.pipe';
import { PackConfigInput, PackConfigPatch } from '../dto/catalog.dto';
import { PackConfig, PackConfigsService } from './pack-configs.service';

@Controller('pack-configs')
export class PackConfigsController {
  constructor(private readonly packConfigs: PackConfigsService) {}

  @Get()
  @RequirePermission('catalog.view')
  list(@CurrentUser() user: AuthUser): Promise<PackConfig[]> {
    return this.packConfigs.list(user);
  }

  @Post()
  @RequirePermission('catalog.manage')
  create(@CurrentUser() user: AuthUser, @Body() body: PackConfigInput): Promise<PackConfig> {
    return this.packConfigs.create(user, body);
  }

  @Patch(':id')
  @RequirePermission('catalog.manage')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Body() body: PackConfigPatch,
  ): Promise<PackConfig> {
    return this.packConfigs.update(user, id, body);
  }
}
