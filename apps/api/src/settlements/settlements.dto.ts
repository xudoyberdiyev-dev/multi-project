import { Currency } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { IsMoney, Trim } from '../common/validation/validation';
import { DATE_ONLY, DOC_NOTE_MAX } from '../documents/documents.dto';
import { PaymentLineInput } from '../warehouse/warehouse.dto';

/**
 * POST /customer-payments (FR-MIJ-04..06). `currency` — qaysi valyutadagi qarz to'lanadi;
 * to'lov qatorlari boshqa valyutada bo'lishi mumkin (to'lov kunidagi kurs bilan o'giriladi).
 */
export class CustomerPaymentInput {
  @IsUUID()
  customerId: string;

  @IsEnum(Currency)
  currency: Currency;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => PaymentLineInput)
  payments: PaymentLineInput[];

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(DOC_NOTE_MAX)
  note?: string | null;
}

/** POST /supplier-payments (FR-XAR-07, -08). Shakli mijoz to'lovi bilan bir xil. */
export class SupplierPaymentInput {
  @IsUUID()
  supplierId: string;

  @IsEnum(Currency)
  currency: Currency;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => PaymentLineInput)
  payments: PaymentLineInput[];

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(DOC_NOTE_MAX)
  note?: string | null;
}

/**
 * POST /debt-adjustments (FR-MIJ-07): `amount` ishorali — musbat qarzni oshiradi (avval avans
 * ishlatiladi), manfiy kamaytiradi (ortig'i avansga). `note` (sabab) majburiy — 409 NOTE_REQUIRED.
 */
export class DebtAdjustmentInput {
  @IsUUID()
  customerId: string;

  @IsEnum(Currency)
  currency: Currency;

  @IsMoney({ allowNegative: true })
  amount: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(DOC_NOTE_MAX)
  note?: string | null;

  /** Musbat tuzatish uchun ixtiyoriy muddat `YYYY-MM-DD` (FR-MIJ-02). */
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(DATE_ONLY, { message: 'dueDate must be a date YYYY-MM-DD' })
  dueDate?: string | null;
}
