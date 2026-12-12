import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PageQuery } from '../common/pagination/cursor';
import { Trim } from '../common/validation/validation';

/** Query satridagi `true`/`false` → boolean (boshqa qiymat — 400). */
const BoolQuery = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  );

export class StockListQuery extends PageQuery {
  @IsOptional()
  @IsUUID()
  locationId?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @BoolQuery()
  @IsBoolean()
  lowOnly?: boolean;
}

export class ProductStockQuery {
  @IsUUID()
  locationId: string;
}
