import { BarcodeUnit, Currency, ProductUnitKind } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateBy,
  ValidateNested,
} from 'class-validator';
import { normalizeBarcode, validateBarcode } from '../barcodes/barcode-rules';
import { PageQuery } from '../../common/pagination/cursor';
import { IsMoney, IsOptionalNotNull, Trim, UniqueBy } from '../../common/validation/validation';

export class AttributeValueInput {
  @IsUUID()
  attributeDefinitionId: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  value: string;
}

/**
 * Shtrix-kod: GTIN (EAN-8/UPC-E, UPC-A, EAN-13, GTIN-14 — nazorat raqami bilan) yoki ichki kod
 * (4..32 belgi, A-Z 0-9 -). Bo'shliqlar olib tashlanadi, harflar katta harfga o'tadi.
 */
const IsBarcode = (): PropertyDecorator =>
  ValidateBy({
    name: 'isBarcode',
    validator: {
      validate: (value: unknown) => typeof value === 'string' && validateBarcode(value).ok,
      defaultMessage: () =>
        '$property must be a GTIN (8, 12, 13 or 14 digits with a valid check digit) ' +
        'or an internal code of 4-32 characters A-Z, 0-9, -',
    },
  });

export class BarcodeInput {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeBarcode(value) : value,
  )
  @IsString()
  @IsBarcode()
  code: string;

  /** PACK — to'liq qadoq (faqat qadoqli tovar), UNIT — juft yoki dona. */
  @IsEnum(BarcodeUnit)
  unit: BarcodeUnit;

  /** PACK uchun "" (standart); qadoqli tovar UNIT uchun majburiy (konfiguratsiyadagi o'lcham). */
  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @MaxLength(50)
  size?: string;
}

/** Bitta tovarga ko'pi bilan shuncha shtrix-kod (har o'lchamga bir nechtadan yetadi). */
export const MAX_BARCODES = 100;

/** POST /products. */
export class ProductInput {
  @IsUUID()
  categoryId: string;

  @IsOptional()
  @IsUUID()
  brandId?: string | null;

  @IsOptional()
  @IsUUID()
  packConfigId?: string | null;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  article: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  /** Rangsiz model uchun bo'sh satr (standart). */
  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @MaxLength(64)
  color?: string;

  @IsEnum(ProductUnitKind)
  unitKind: ProductUnitKind;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  minStock?: number | null;

  @IsOptionalNotNull()
  @IsBoolean()
  isActive?: boolean;

  @IsOptionalNotNull()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttributeValueInput)
  @UniqueBy('attributeDefinitionId')
  attributes?: AttributeValueInput[];

  /** Shtrix-kodlar; PATCH da berilsa — to'liq ro'yxat almashtiriladi ([] — hammasi o'chadi). */
  @IsOptionalNotNull()
  @IsArray()
  @ArrayMaxSize(MAX_BARCODES)
  @ValidateNested({ each: true })
  @Type(() => BarcodeInput)
  @UniqueBy('code')
  barcodes?: BarcodeInput[];
}

/** PATCH /products/{id}: hamma maydon ixtiyoriy; berilganlari o'zgaradi. */
export class ProductPatch {
  @IsOptionalNotNull()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsUUID()
  brandId?: string | null;

  @IsOptional()
  @IsUUID()
  packConfigId?: string | null;

  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  article?: string;

  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name?: string;

  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @MaxLength(64)
  color?: string;

  @IsOptionalNotNull()
  @IsEnum(ProductUnitKind)
  unitKind?: ProductUnitKind;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  minStock?: number | null;

  @IsOptionalNotNull()
  @IsBoolean()
  isActive?: boolean;

  @IsOptionalNotNull()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttributeValueInput)
  @UniqueBy('attributeDefinitionId')
  attributes?: AttributeValueInput[];

  /** Shtrix-kodlar; PATCH da berilsa — to'liq ro'yxat almashtiriladi ([] — hammasi o'chadi). */
  @IsOptionalNotNull()
  @IsArray()
  @ArrayMaxSize(MAX_BARCODES)
  @ValidateNested({ each: true })
  @Type(() => BarcodeInput)
  @UniqueBy('code')
  barcodes?: BarcodeInput[];
}

export class ProductSizeInput {
  /** O'lchamsiz dona tovar uchun "". */
  @Trim()
  @IsString()
  @MaxLength(50)
  size: string;

  @IsMoney()
  wholesaleUnitPrice: string;

  @IsMoney()
  retailUnitPrice: string;

  @IsOptionalNotNull()
  @IsBoolean()
  isActive?: boolean;
}

/** PUT /products/{id}/prices. */
export class ProductPricesInput {
  @IsEnum(Currency)
  priceCurrency: Currency;

  @IsOptional()
  @IsMoney()
  wholesalePackPrice?: string | null;

  @IsOptional()
  @IsMoney()
  retailUnitPrice?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductSizeInput)
  @UniqueBy('size')
  sizes?: ProductSizeInput[] | null;
}

export class ProductListQuery extends PageQuery {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;
}
