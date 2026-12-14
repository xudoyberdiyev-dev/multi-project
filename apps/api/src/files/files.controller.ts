import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Public } from '../common/auth/decorators';
import { IdParamPipe } from '../common/validation/id-param.pipe';
import { FileContent, FilesService } from './files.service';

function send(res: Response, file: FileContent, cache: string): void {
  res
    .status(200)
    .type(file.mimeType)
    .setHeader('Cache-Control', cache)
    .setHeader('X-Content-Type-Options', 'nosniff')
    .send(file.body);
}

@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  /** Kompaniya fayli (logo, mahsulot rasmi) — istalgan kirgan foydalanuvchi o'qiydi. */
  @Get(':id')
  async get(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Res() res: Response,
  ): Promise<void> {
    send(res, await this.files.read(user.companyId, id), 'private, max-age=300');
  }

  /** Imzolangan havola (`logoUrl`) — token kerak emas, `<img src>` uchun. */
  @Public()
  @Get(':id/content')
  async content(
    @Param('id', IdParamPipe) id: string,
    @Query('exp') exp: string,
    @Query('sig') sig: string,
    @Res() res: Response,
  ): Promise<void> {
    send(res, await this.files.readSigned(id, exp, sig), 'private, max-age=3600');
  }
}
