import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsOptionalNotNull, Trim } from '../common/validation/validation';

/** PATCH /company (FR-TIZ-04): berilgan maydonlar o'zgaradi; phone/address — `null` bilan tozalanadi. */
export class CompanyPatch {
  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name?: string;

  /** Chekda ko'rinadigan matn — bir nechta raqam bo'lishi mumkin, shuning uchun erkin format. */
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  phone?: string | null;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(300)
  address?: string | null;
}
