import { DocumentType } from '@prisma/client';
import {
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { PageQuery } from '../common/pagination/cursor';
import { Trim } from '../common/validation/validation';

export const DOC_NOTE_MAX = 1000;
export const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export class DocumentListQuery extends PageQuery {
  @IsOptional()
  @IsEnum(DocumentType)
  type?: DocumentType;

  /** `YYYY-MM-DD`, Asia/Tashkent kuni, shu kun ham kiradi. */
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(DATE_ONLY, { message: 'from must be a date YYYY-MM-DD' })
  from?: string;

  /** `YYYY-MM-DD`, Asia/Tashkent kuni, shu kun ham kiradi. */
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(DATE_ONLY, { message: 'to must be a date YYYY-MM-DD' })
  to?: string;

  @IsOptional()
  @IsUUID()
  supplierId?: string;
}

/** POST /documents/{id}/cancel. */
export class CancelInput {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(DOC_NOTE_MAX)
  note: string;
}
