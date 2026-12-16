import { Currency, ProductUnitKind } from '@prisma/client';
import { Type } from 'class-transformer';
import {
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
  ValidateNested,
} from 'class-validator';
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
