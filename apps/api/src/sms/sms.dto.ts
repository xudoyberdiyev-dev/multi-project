import { Currency } from '@prisma/client';
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { SMS_TEMPLATE_MAX_LENGTH } from './sms-template';

/** PUT /settings/sms-template (FR-HIS-16). */
export class SmsTemplateInput {
  @IsString()
  @IsNotEmpty()
  @MaxLength(SMS_TEMPLATE_MAX_LENGTH)
  text: string;
}

/** POST /customers/{id}/sms — tana ixtiyoriy (web bo'sh tana yuboradi). */
export class DebtSmsInput {
  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;
}
