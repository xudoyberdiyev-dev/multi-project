import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsOptionalNotNull, Trim, UniqueBy } from '../../common/validation/validation';

export const NAME_MAX = 100;

// ── Kategoriya ──
export class CategoryInput {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_MAX)
  name: string;

  @IsOptionalNotNull()
  @IsBoolean()
  isActive?: boolean;
}

export class CategoryPatch {
  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_MAX)
  name?: string;

  @IsOptionalNotNull()
  @IsBoolean()
  isActive?: boolean;
}

// ── Belgi (atribut) ──
export class AttributeInput {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_MAX)
  name: string;

  @IsOptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  sortOrder?: number;
}

export class AttributePatch {
  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_MAX)
  name?: string;

  @IsOptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  sortOrder?: number;
}

// ── Brend ──
export class BrandInput {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_MAX)
  name: string;
}

// ── Qadoq konfiguratsiyasi ──
export class PackConfigItemInput {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  size: string;

  @IsInt()
  @Min(1)
  @Max(10_000)
  quantity: number;
}

export class PackConfigInput {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_MAX)
  name: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PackConfigItemInput)
  @UniqueBy('size')
  items: PackConfigItemInput[];
}

export class PackConfigPatch {
  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_MAX)
  name?: string;

  @IsOptionalNotNull()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PackConfigItemInput)
  @UniqueBy('size')
  items?: PackConfigItemInput[];
}
