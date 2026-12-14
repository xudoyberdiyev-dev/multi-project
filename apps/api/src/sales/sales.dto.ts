import { Currency, DocumentStatus, LineMode, SaleKind } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { DATE_ONLY, DOC_NOTE_MAX } from '../documents/documents.dto';
import { PageQuery } from '../common/pagination/cursor';
import { IsMoney, IsOptionalNotNull, Trim, UniqueBy } from '../common/validation/validation';
import { MAX_LINES, MAX_QUANTITY, PaymentLineInput, SIZE_MAX } from '../warehouse/warehouse.dto';

/** Yarim qadoqda xaridor tanlagan o'lcham va juftlar soni (FR-SAV-04). */
export class HalfPackItemInput {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(SIZE_MAX)
  size: string;

  @IsInt()
  @Min(1)
  @Max(10_000)
  quantity: number;
}

/**
 * Savdo qatori (FR-SAV-03):
 *  - FULL_PACK — `quantity` qadoq;
 *  - HALF_PACK — bitta qadoq ochiladi, `items` — tanlangan o'lcham/juftlar (`quantity` berilmaydi);
 *  - UNIT — `size` o'lchamdan `quantity` juft (ochiq qadoqlardan, FIFO);
 *  - PIECE — dona tovar, `size` (o'lchamsiz tovarda "" yoki berilmaydi), `quantity` dona.
 * `discount` — shu qator uchun chegirma summasi (savdo valyutasida, FR-SAV-07).
 */
export class SaleLineInput {
  @IsUUID()
  productId: string;

  @IsEnum(LineMode)
  mode: LineMode;

  @IsOptionalNotNull()
  @IsInt()
  @Min(1)
  @Max(MAX_QUANTITY)
  quantity?: number;

  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @MaxLength(SIZE_MAX)
  size?: string;

  @IsOptionalNotNull()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => HalfPackItemInput)
  @UniqueBy('size')
  items?: HalfPackItemInput[];

  @IsOptionalNotNull()
  @IsMoney()
  discount?: string;
}

/** POST /sales va POST /sales/preview. */
export class SaleInput {
  @IsEnum(SaleKind)
  saleKind: SaleKind;

  /** Berilmasa: ulgurji — faol ombor, chakana — faol do'kon (nomi bo'yicha birinchisi). */
  @IsOptional()
  @IsUUID()
  locationId?: string | null;

  /** Ulgurjida va qarz qolsa majburiy (FR-SAV-02). */
  @IsOptional()
  @IsUUID()
  customerId?: string | null;

  @IsEnum(Currency)
  currency: Currency;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => SaleLineInput)
  lines: SaleLineInput[];

  /** Butun savdo chegirmasi summasi (FR-SAV-07). */
  @IsOptionalNotNull()
  @IsMoney()
  discount?: string;

  @IsOptionalNotNull()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => PaymentLineInput)
  payments?: PaymentLineInput[];

  /** Nasiya muddati `YYYY-MM-DD` (FR-MIJ-02); berilmasa — mijozning `defaultDueDays`. */
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(DATE_ONLY, { message: 'dueDate must be a date YYYY-MM-DD' })
  dueDate?: string | null;

  /** Juft sotuvida qadoq ochishga rozilik (FR-OMB-06): ochish kerak bo'lsa majburiy. */
  @IsOptionalNotNull()
  @IsBoolean()
  allowPackOpening?: boolean;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(DOC_NOTE_MAX)
  note?: string | null;
}

export class SaleListQuery extends PageQuery {
  /** `YYYY-MM-DD`, Asia/Tashkent kuni, shu kun ham kiradi. */
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(DATE_ONLY, { message: 'from must be a date YYYY-MM-DD' })
  from?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(DATE_ONLY, { message: 'to must be a date YYYY-MM-DD' })
  to?: string;

  @IsOptional()
  @IsEnum(SaleKind)
  saleKind?: SaleKind;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  locationId?: string;

  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;
}
