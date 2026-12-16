import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { DOC_NOTE_MAX } from '../documents/documents.dto';
import { IsOptionalNotNull, Trim } from '../common/validation/validation';
import { SaleLineInput } from '../sales/sales.dto';
import { MAX_LINES, MAX_QUANTITY, PaymentLineInput, SIZE_MAX } from '../warehouse/warehouse.dto';

/**
 * Qaytariladigan qator (FR-QAY-01, -02): asl savdo (yoki almashtirishda berilgan) qatori bo'yicha.
 *  - asl qator FULL_PACK: `size` berilmasa — `quantity` butun qadoq (to'liq qadoq qoldig'iga);
 *    `size` berilsa — shu o'lchamdan `quantity` juft (ochiq qadoqqa);
 *  - asl qator UNIT / HALF_PACK — juftlar (ochiq qadoqqa), `size` asl qator o'lchami;
 *  - asl qator PIECE — dona.
 * `defective: true` — qaytgan tovar brak: qaytarishdan keyin bog'langan brak hujjati (FR-QAY-07).
 */
export class ReturnLineInput {
  @IsUUID()
  sourceLineId: string;

  @IsInt()
  @Min(1)
  @Max(MAX_QUANTITY)
  quantity: number;

  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @MaxLength(SIZE_MAX)
  size?: string;

  @IsOptionalNotNull()
  @IsBoolean()
  defective?: boolean;
}

/** POST /sale-returns (FR-QAY-01..05, -07). */
export class SaleReturnInput {
  @IsUUID()
  saleId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => ReturnLineInput)
  lines: ReturnLineInput[];

  /** Naqd qaytarish (savdo valyutasida); qolgani qarzdan ayiriladi, ortig'i avans (FR-QAY-05). */
  @IsOptionalNotNull()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => PaymentLineInput)
  payments?: PaymentLineInput[];

  /** Tovar qaytadigan joy; berilmasa — savdo joyi. */
  @IsOptional()
  @IsUUID()
  locationId?: string | null;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(DOC_NOTE_MAX)
  note?: string | null;
}

/** POST /exchanges (FR-QAY-04): qaytgan va berilgan tovar bitta hujjatda, narxlar teng. */
export class ExchangeInput {
  @IsUUID()
  saleId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => ReturnLineInput)
  returnLines: ReturnLineInput[];

  /** Savdo qatori shakli (chegirmasiz); narx — asl savdo turi va valyutasidagi bugungi narx. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => SaleLineInput)
  newLines: SaleLineInput[];

  @IsOptionalNotNull()
  @IsBoolean()
  allowPackOpening?: boolean;

  @IsOptional()
  @IsUUID()
  locationId?: string | null;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(DOC_NOTE_MAX)
  note?: string | null;
}
