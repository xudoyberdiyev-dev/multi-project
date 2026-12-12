import { ValidationError, ValidationPipe } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { ValidateBy, ValidateIf, ValidationOptions, buildMessage } from 'class-validator';
import { ApiError, FieldError } from '../errors/api-errors';
import { isMoneyString, isNegativeMoney } from '../money/money';

function flatten(errors: ValidationError[], parent = ''): FieldError[] {
  const out: FieldError[] = [];
  for (const e of errors) {
    const field = parent ? `${parent}.${e.property}` : e.property;
    for (const message of Object.values(e.constraints ?? {})) {
      out.push({ field, message });
    }
    if (e.children?.length) out.push(...flatten(e.children, field));
  }
  return out;
}

/**
 * Global ValidationPipe: noma'lum maydonlar rad etiladi, turlar avtomatik o'zgartirilmaydi
 * (pul uchun JSON son yuborilsa — 400). Xato maydonlari `errors` ga yoziladi.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: false },
    stopAtFirstError: false,
    exceptionFactory: (errors) => new ApiError('VALIDATION', 'Validation failed', flatten(errors)),
  });
}

/** Satr bo'lsa bosh va oxiridagi bo'shliqlarni olib tashlaydi. */
export const Trim = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

/** Pul satri: `^-?\d{1,16}(\.\d{1,2})?$`; JSON son qabul qilinmaydi. */
export function IsMoney(
  opts: { allowNegative?: boolean } = {},
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isMoney',
      validator: {
        validate: (value: unknown) =>
          isMoneyString(value) && (opts.allowNegative || !isNegativeMoney(value)),
        defaultMessage: buildMessage(
          (each) =>
            `${each}$property must be a money string like "144000.00"` +
            (opts.allowNegative ? '' : ' (not negative)'),
          validationOptions,
        ),
      },
    },
    validationOptions,
  );
}

/** Massivdagi obyektlar `key` maydoni bo'yicha takrorlanmasligi kerak. */
export function UniqueBy(key: string, validationOptions?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'uniqueBy',
      validator: {
        validate: (value: unknown) => {
          if (!Array.isArray(value)) return true;
          const keys = value.map((v: unknown) =>
            typeof v === 'object' && v !== null ? (v as Record<string, unknown>)[key] : v,
          );
          return new Set(keys).size === keys.length;
        },
        defaultMessage: buildMessage(
          (each) => `${each}$property must not contain duplicate ${key} values`,
          validationOptions,
        ),
      },
    },
    validationOptions,
  );
}

/** Telefon raqami E.164 formatida, masalan +998901234567. */
export const PHONE_PATTERN = /^\+[1-9]\d{7,14}$/;

/** bcrypt 72 baytdan uzun parolni kesib tashlaydi, shuning uchun yuqori chegara 72. */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;

/**
 * Maydon berilmasa (undefined) — tekshirilmaydi, lekin `null` rad etiladi.
 * NULL bo'lmaydigan ustunlar uchun (`@IsOptional()` null'ni ham o'tkazib yuboradi).
 */
export const IsOptionalNotNull = (): PropertyDecorator =>
  ValidateIf((_obj: object, value: unknown) => value !== undefined);
