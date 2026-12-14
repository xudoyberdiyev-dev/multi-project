import { Currency, ExpenseKind, LineMode, PaymentMethod, WriteOffReason } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { DOC_NOTE_MAX } from '../documents/documents.dto';
import { IsMoney, IsOptionalNotNull, Trim, UniqueBy } from '../common/validation/validation';

export const MAX_LINES = 500;
export const MAX_QUANTITY = 1_000_000;
export const SIZE_MAX = 50;

export class PackItemInput {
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

export class PaymentLineInput {
  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @IsEnum(Currency)
  currency: Currency;

  /** Musbat summa; kassadan chiqqani uchun Payment qatorida manfiy saqlanadi. */
  @IsMoney()
  amount: string;
}

/**
 * Kirim qatori. `size` — spetsifikatsiyadagi PurchaseLineInput ga qo'shilgan (dona tovar o'lchami
 * uchun zarur, docs/sprint-2.md "Chetlanishlar").
 */
export class PurchaseLineInput {
  @IsUUID()
  productId: string;

  @IsEnum(LineMode)
  mode: LineMode;

  @IsInt()
  @Min(1)
  @Max(MAX_QUANTITY)
  quantity: number;

  /** PACKED: bitta qadoq narxi; PIECE: bitta dona narxi. */
  @IsMoney()
  unitPrice: string;

  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @MaxLength(SIZE_MAX)
  size?: string;

  /** FR-XAR-03: qadoq tarkibi standart konfiguratsiyadan farq qilsa. */
  @IsOptionalNotNull()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => PackItemInput)
  @UniqueBy('size')
  packItems?: PackItemInput[];
}

export class PurchaseInput {
  @IsUUID()
  supplierId: string;

  @IsUUID()
  locationId: string;

  @IsEnum(Currency)
  currency: Currency;

  /** ISO 8601; berilmasa — hozir. Kelajakdagi sana (Asia/Tashkent bo'yicha) — 400. */
  @IsOptionalNotNull()
  @IsISO8601({ strict: true })
  documentDate?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => PurchaseLineInput)
  lines: PurchaseLineInput[];

  @IsOptionalNotNull()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => PaymentLineInput)
  payments?: PaymentLineInput[];

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(DOC_NOTE_MAX)
  note?: string | null;
}

export class PackOpeningInput {
  @IsUUID()
  locationId: string;

  @IsUUID()
  productId: string;

  @IsInt()
  @Min(1)
  @Max(1000)
  count: number;
}

/** Ko'chirish va brak qatori: FULL_PACK (qadoq), UNIT (`size` juftlari), PIECE (dona). */
export class StockLineInput {
  @IsUUID()
  productId: string;

  @IsEnum(LineMode)
  mode: LineMode;

  @IsInt()
  @Min(1)
  @Max(MAX_QUANTITY)
  quantity: number;

  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @MaxLength(SIZE_MAX)
  size?: string;
}

export class TransferInput {
  @IsUUID()
  locationId: string;

  @IsUUID()
  toLocationId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => StockLineInput)
  lines: StockLineInput[];

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(DOC_NOTE_MAX)
  note?: string | null;
}

export class WriteOffInput {
  @IsUUID()
  locationId: string;

  @IsEnum(WriteOffReason)
  writeOffReason: WriteOffReason;

  @IsOptional()
  @IsUUID()
  relatedDocId?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => StockLineInput)
  lines: StockLineInput[];

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(DOC_NOTE_MAX)
  note?: string | null;
}

export class ExpenseInput {
  @IsEnum(ExpenseKind)
  expenseKind: ExpenseKind;

  @IsOptional()
  @IsUUID()
  relatedDocId?: string | null;

  @IsEnum(Currency)
  currency: Currency;

  @IsMoney()
  total: string;

  @IsOptionalNotNull()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => PaymentLineInput)
  payments?: PaymentLineInput[];

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(DOC_NOTE_MAX)
  note?: string | null;
}

/**
 * POST /purchase-returns (FR-XAR-09): yetkazib beruvchiga qaytarish. Tovar faqat shu yetkazib
 * beruvchi kirimlari partiyalaridan (`relatedDocId` berilsa — faqat shu kirimdan) FIFO olinadi.
 * `payments` — yetkazib beruvchi qaytargan pul (kassaga kiradi).
 */
export class PurchaseReturnInput {
  @IsUUID()
  supplierId: string;

  @IsUUID()
  locationId: string;

  @IsOptional()
  @IsUUID()
  relatedDocId?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => StockLineInput)
  lines: StockLineInput[];

  @IsOptionalNotNull()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => PaymentLineInput)
  payments?: PaymentLineInput[];

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(DOC_NOTE_MAX)
  note?: string | null;
}
