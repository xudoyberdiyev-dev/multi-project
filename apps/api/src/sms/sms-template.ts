import { Currency } from '@prisma/client';
import { BusinessError } from '../common/errors/business-error';
import { dec } from '../common/money/convert';

/** SMS shablonidagi o'zgaruvchilar (FR-HIS-16): `{name}`, `{debt}`, `{currency}`, `{dueDate}`, `{company}`. */
export const SMS_VARIABLES = ['name', 'debt', 'currency', 'dueDate', 'company'] as const;
export type SmsVariable = (typeof SMS_VARIABLES)[number];

export const SMS_TEMPLATE_MAX_LENGTH = 500;

/** Egasi shablon saqlamaguncha ishlatiladigan matn (standart tanlov, docs/sprint-5.md). */
export const DEFAULT_SMS_TEMPLATE =
  "Hurmatli {name}! Sizning {debt} {currency} qarzingiz bor. To'lov muddati: {dueDate}. {company}";

const PLACEHOLDER = /\{([^{}]*)\}/g;

/** Shablondagi noma'lum o'zgaruvchilar — 409 TEMPLATE_INVALID (`errors` da ro'yxat). */
export function assertValidTemplate(text: string): void {
  const unknown = new Set<string>();
  for (const m of text.matchAll(PLACEHOLDER)) {
    if (!(SMS_VARIABLES as readonly string[]).includes(m[1])) unknown.add(m[0]);
  }
  if (unknown.size) {
    throw new BusinessError(
      'TEMPLATE_INVALID',
      `Unknown placeholders: ${[...unknown].join(', ')}`,
      [...unknown].map((placeholder) => ({ placeholder, allowed: [...SMS_VARIABLES] })),
    );
  }
}

/** Shablonni to'ldiradi. Saqlangan shablon tekshirilgan, shuning uchun noma'lum o'zgaruvchi yo'q. */
export function renderTemplate(text: string, values: Record<SmsVariable, string>): string {
  return text
    .replace(PLACEHOLDER, (whole, name: string) =>
      (SMS_VARIABLES as readonly string[]).includes(name) ? values[name as SmsVariable] : whole,
    )
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * SMS uchun summa: minglar bo'sh joy bilan, kasr vergul bilan, ",00" tushiriladi
 * (`144000.00` → `144 000`, `50.5` → `50,50`).
 */
export function formatSmsAmount(amount: string): string {
  const fixed = dec(amount).toFixed(2);
  const negative = fixed.startsWith('-');
  const [intPart, frac] = (negative ? fixed.slice(1) : fixed).split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${negative ? '-' : ''}${grouped}${frac === '00' ? '' : `,${frac}`}`;
}

/** `{currency}` qiymati: so'm yoki USD. */
export function smsCurrency(currency: Currency): string {
  return currency === Currency.UZS ? "so'm" : 'USD';
}

/** `YYYY-MM-DD` → `DD.MM.YYYY`; muddat yo'q bo'lsa "-". */
export function formatSmsDate(isoDate: string | null): string {
  if (!isoDate) return '-';
  const [y, m, d] = isoDate.split('-');
  return `${d}.${m}.${y}`;
}
