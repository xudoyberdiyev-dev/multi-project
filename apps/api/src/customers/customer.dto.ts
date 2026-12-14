import { CustomerType, SmsMode } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PageQuery } from '../common/pagination/cursor';
import { IsOptionalNotNull, PHONE_PATTERN, Trim } from '../common/validation/validation';

export const CUSTOMER_NAME_MAX = 200;
export const NOTE_MAX = 1000;
export const DUE_DAYS_MAX = 3650;

const PHONE_MESSAGE = 'phone must be in E.164 format, e.g. +998901234567';

/** POST /customers (FR-MIJ-01, FR-MIJ-02). */
export class CustomerInput {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(CUSTOMER_NAME_MAX)
  name: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone?: string | null;

  @IsEnum(CustomerType)
  type: CustomerType;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(NOTE_MAX)
  note?: string | null;

  @IsOptionalNotNull()
  @IsEnum(SmsMode)
  smsMode?: SmsMode;

  /** Mijoz darajasidagi nasiya muddati, kun (FR-MIJ-02). */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(DUE_DAYS_MAX)
  defaultDueDays?: number | null;

  @IsOptionalNotNull()
  @IsBoolean()
  isActive?: boolean;

  /** Shu telefon bilan mijoz bo'lsa ham saqlash (PHONE_DUPLICATE_WARNING ni tasdiqlash). */
  @IsOptionalNotNull()
  @IsBoolean()
  confirmDuplicate?: boolean;
}

/** PATCH /customers/{id}: berilgan maydonlar o'zgaradi. */
export class CustomerPatch {
  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(CUSTOMER_NAME_MAX)
  name?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone?: string | null;

  @IsOptionalNotNull()
  @IsEnum(CustomerType)
  type?: CustomerType;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(NOTE_MAX)
  note?: string | null;

  @IsOptionalNotNull()
  @IsEnum(SmsMode)
  smsMode?: SmsMode;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(DUE_DAYS_MAX)
  defaultDueDays?: number | null;

  @IsOptionalNotNull()
  @IsBoolean()
  isActive?: boolean;

  @IsOptionalNotNull()
  @IsBoolean()
  confirmDuplicate?: boolean;
}

export class CustomerListQuery extends PageQuery {
  /** Ism yoki telefon bo'yicha qidiruv. */
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsEnum(CustomerType)
  type?: CustomerType;

  /** `name` (odatiy) yoki `debt` — qarz kamayish tartibida (FR-MIJ-03). */
  @IsOptional()
  @IsIn(['name', 'debt'])
  sort?: 'name' | 'debt';
}
