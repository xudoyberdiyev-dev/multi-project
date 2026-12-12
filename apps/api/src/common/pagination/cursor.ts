import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ApiError } from '../errors/api-errors';

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 100;

/** `?cursor=&limit=` (ADR-019). */
export class PageQuery {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/** Kursor — tashqaridan qaraganda shaffof (base64url JSON). */
export function encodeCursor(value: Record<string, string>): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

export function decodeCursor<K extends string>(cursor: string, keys: K[]): Record<K, string> {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      parsed &&
      typeof parsed === 'object' &&
      keys.every((k) => typeof (parsed as Record<string, unknown>)[k] === 'string')
    ) {
      return parsed as Record<K, string>;
    }
  } catch {
    // pastda 400
  }
  throw new ApiError('VALIDATION', 'Invalid cursor', [
    { field: 'cursor', message: 'invalid cursor' },
  ]);
}
