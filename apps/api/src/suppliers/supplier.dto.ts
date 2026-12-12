import { IsBoolean, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PageQuery } from '../common/pagination/cursor';
import { IsOptionalNotNull, PHONE_PATTERN, Trim } from '../common/validation/validation';

export const SUPPLIER_NAME_MAX = 200;
export const NOTE_MAX = 1000;

/** POST /suppliers. */
export class SupplierInput {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(SUPPLIER_NAME_MAX)
  name: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Matches(PHONE_PATTERN, { message: 'phone must be in E.164 format, e.g. +998901234567' })
  phone?: string | null;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(NOTE_MAX)
  note?: string | null;

  @IsOptionalNotNull()
  @IsBoolean()
  isActive?: boolean;

  /** Shu telefon bilan yetkazib beruvchi bo'lsa ham saqlash (PHONE_DUPLICATE_WARNING ni tasdiqlash). */
  @IsOptionalNotNull()
  @IsBoolean()
  confirmDuplicate?: boolean;
}

/** PATCH /suppliers/{id}: berilgan maydonlar o'zgaradi. */
export class SupplierPatch {
  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(SUPPLIER_NAME_MAX)
  name?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Matches(PHONE_PATTERN, { message: 'phone must be in E.164 format, e.g. +998901234567' })
  phone?: string | null;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(NOTE_MAX)
  note?: string | null;

  @IsOptionalNotNull()
  @IsBoolean()
  isActive?: boolean;

  @IsOptionalNotNull()
  @IsBoolean()
  confirmDuplicate?: boolean;
}

export class SupplierListQuery extends PageQuery {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  q?: string;
}
