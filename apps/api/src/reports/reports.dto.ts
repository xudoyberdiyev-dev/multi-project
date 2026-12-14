import { Currency, SaleKind } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const REPORT_NAMES = [
  'sales',
  'stock',
  'movements',
  'product-profit',
  'debtors',
  'top-customers',
  'supplier-debts',
  'cash',
  'expenses',
] as const;
export type ReportName = (typeof REPORT_NAMES)[number];

export const GROUP_BY = ['day', 'week', 'month'] as const;
export type GroupBy = (typeof GROUP_BY)[number];

/** GET /reports/{name} so'rovi (FR-HIS-05..13). Har hisobot o'ziga tegishli maydonlarni oladi. */
export class ReportQuery {
  /** Hisobot valyutasi (FR-HIS-05); qarz va kassa hisobotlarida — qaysi valyuta hisobi. */
  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  @IsOptional()
  @Matches(DATE, { message: 'from must be YYYY-MM-DD' })
  from?: string;

  @IsOptional()
  @Matches(DATE, { message: 'to must be YYYY-MM-DD' })
  to?: string;

  @IsOptional()
  @IsUUID()
  locationId?: string;

  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @IsIn(GROUP_BY)
  groupBy?: GroupBy;

  @IsOptional()
  @IsEnum(SaleKind)
  saleKind?: SaleKind;

  /** debtors: faqat muddati o'tganlar. */
  @IsOptional()
  @IsIn(['true', 'false'])
  overdueOnly?: 'true' | 'false';

  /** top-customers: `volume` (standart) yoki `profit` (faqat cost.view bilan). */
  @IsOptional()
  @IsIn(['volume', 'profit'])
  sort?: 'volume' | 'profit';

  /** top-customers: qatorlar soni (standart 20). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
