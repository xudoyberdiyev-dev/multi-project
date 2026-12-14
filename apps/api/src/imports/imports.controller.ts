import {
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsIn, IsOptional } from 'class-validator';
import { Response } from 'express';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import {
  IdempotencyKey,
  IdempotencyRequest,
} from '../common/idempotency/idempotency-key.decorator';
import { Page, PageQuery } from '../common/pagination/cursor';
import { IdParamPipe } from '../common/validation/id-param.pipe';
import { UploadedBinary } from '../files/uploaded-file';
import { MAX_IMPORT_BYTES, SectionName } from './import-format';
import { ImportJobView, ImportsService } from './imports.service';

export class TemplateQuery {
  @IsOptional()
  @IsIn(['xlsx', 'csv'])
  format?: 'xlsx' | 'csv';

  /** CSV uchun bo'lim (xlsx da uchalasi bitta faylda). */
  @IsOptional()
  @IsIn(['stock', 'customers', 'suppliers'])
  section?: SectionName;
}

@Controller('imports')
@RequirePermission('import.run')
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  @Get('template')
  async template(@Query() query: TemplateQuery, @Res() res: Response): Promise<void> {
    const format = query.format ?? 'xlsx';
    const section = query.section ?? 'stock';
    const body = await this.imports.template(format, section);
    const name = format === 'xlsx' ? 'multishop-import.xlsx' : `multishop-import-${section}.csv`;
    res
      .status(200)
      .type(
        format === 'xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'text/csv; charset=utf-8',
      )
      .setHeader('Content-Disposition', `attachment; filename="${name}"`)
      .send(body);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: PageQuery): Promise<Page<ImportJobView>> {
    return this.imports.list(user, query);
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_BYTES, files: 1, fields: 5 } }),
  )
  upload(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: UploadedBinary | undefined,
  ): Promise<ImportJobView> {
    return this.imports.upload(user, file);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', IdParamPipe) id: string): Promise<ImportJobView> {
    return this.imports.get(user, id);
  }

  @Post(':id/apply')
  apply(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @IdempotencyKey() idem: IdempotencyRequest,
  ): Promise<ImportJobView> {
    return this.imports.apply(user, id, idem);
  }

  @Post(':id/rollback')
  rollback(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @IdempotencyKey() idem: IdempotencyRequest,
  ): Promise<ImportJobView> {
    return this.imports.rollback(user, id, idem);
  }
}
