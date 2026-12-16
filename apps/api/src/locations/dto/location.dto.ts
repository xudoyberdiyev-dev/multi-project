import { LocationType } from '@prisma/client';
import { IsBoolean, IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { IsOptionalNotNull, Trim } from '../../common/validation/validation';
import { NAME_MAX } from '../../catalog/dto/catalog.dto';

// ── Joy (ombor / do'kon) ──
export class LocationInput {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_MAX)
  name: string;

  @IsEnum(LocationType)
  type: LocationType;

  @IsOptionalNotNull()
  @IsBoolean()
  isActive?: boolean;
}

export class LocationPatch {
  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_MAX)
  name?: string;

  @IsOptionalNotNull()
  @IsEnum(LocationType)
  type?: LocationType;

  @IsOptionalNotNull()
  @IsBoolean()
  isActive?: boolean;
}
