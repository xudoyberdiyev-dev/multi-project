import { Locale } from '@prisma/client';
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from '../../common/validation/validation';

export class MeUpdate {
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fullName?: string;

  @IsOptional()
  @IsEnum(Locale)
  locale?: Locale;
}

export interface Me {
  id: string;
  phone: string;
  fullName: string;
  locale: Locale;
  companyId: string;
  permissions: string[];
}
