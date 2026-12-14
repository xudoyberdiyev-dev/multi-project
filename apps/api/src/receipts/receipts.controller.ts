import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { Locale } from '@prisma/client';
import { IsEnum, IsIn, IsOptional } from 'class-validator';
import { Response } from 'express';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../common/auth/decorators';
import { IdParamPipe } from '../common/validation/id-param.pipe';
import { RECEIPT_FORMATS, ReceiptFormat } from './receipt-pdf';
import { ReceiptsService } from './receipts.service';

export class ReceiptQuery {
  /** `58`, `80` (standart) — lenta; `a4` — nakladnoy. */
  @IsOptional()
  @IsIn(RECEIPT_FORMATS)
  format?: ReceiptFormat;

  /** Yorliqlar alifbosi; berilmasa — foydalanuvchi sozlamasi. */
  @IsOptional()
  @IsEnum(Locale)
  locale?: Locale;
}

@Controller('documents')
export class ReceiptsController {
  constructor(private readonly receipts: ReceiptsService) {}

  @Get(':id/receipt')
  @RequirePermission('sale.view')
  async receipt(
    @CurrentUser() user: AuthUser,
    @Param('id', IdParamPipe) id: string,
    @Query() query: ReceiptQuery,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.receipts.render(user, id, query.format ?? '80', query.locale);
    res
      .status(200)
      .type('application/pdf')
      .setHeader('Content-Disposition', `inline; filename="${file.filename}"`)
      .setHeader('Cache-Control', 'no-store')
      .send(file.body);
  }
}
