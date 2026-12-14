import { Body, Controller, Get, Patch, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import { ImageUpload } from '../files/upload';
import { UploadedBinary } from '../files/uploaded-file';
import { CompanyPatch } from './company.dto';
import { CompanyService, CompanyView } from './company.service';

@Controller('company')
export class CompanyController {
  constructor(private readonly company: CompanyService) {}

  /** Istalgan kirgan foydalanuvchi (chek sarlavhasi uchun ham kerak). */
  @Get()
  get(@CurrentUser() user: AuthUser): Promise<CompanyView> {
    return this.company.get(user);
  }

  @Patch()
  @RequirePermission('settings.manage')
  update(@CurrentUser() user: AuthUser, @Body() body: CompanyPatch): Promise<CompanyView> {
    return this.company.update(user, body);
  }

  @Put('logo')
  @RequirePermission('settings.manage')
  @UseInterceptors(ImageUpload())
  logo(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: UploadedBinary | undefined,
  ): Promise<CompanyView> {
    return this.company.uploadLogo(user, file);
  }
}
