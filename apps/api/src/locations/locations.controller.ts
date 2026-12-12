import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import { IdParamPipe } from '../common/validation/id-param.pipe';
import { LocationInput, LocationPatch } from './dto/location.dto';
import { Location, LocationsService } from './locations.service';

@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  /** Har qanday kirgan foydalanuvchi. */
  @Get()
  list(@CurrentUser() user: AuthUser): Promise<Location[]> {
    return this.locations.list(user);
  }

  @Post()
  @RequirePermission('settings.manage')
  create(@CurrentUser() user: AuthUser, @Body() body: LocationInput): Promise<Location> {
    return this.locations.create(user, body);
  }

  @Patch(':id')
  @RequirePermission('settings.manage')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Body() body: LocationPatch,
  ): Promise<Location> {
    return this.locations.update(user, id, body);
  }
}
