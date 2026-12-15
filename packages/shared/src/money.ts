import Decimal from 'decimal.js';

/**
 * Pul bilan ishlash (ADR-015): JS float ishlatilmaydi. API pulni satr sifatida beradi
 * ("144000.00"), hisob-kitob faqat Decimal bilan, yaxlitlash ROUND_HALF_UP.
 */
export const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type MoneyValue = InstanceType<typeof Money>;

export type Currency = 'UZS' | 'USD';

/** So'rovga yuboriladigan pul satri: 1..16 butun raqam, 0..2 kasr (manfiy emas). */
export const MONEY_INPUT_PATTERN = /^\d{1,16}(\.\d{1,2})?$/;

/** Bo'sh yoki noto'g'ri qiymat — 0. */
export function dec(value: string | number | MoneyValue | null | undefined): MoneyValue {
  if (value === null || value === undefined || value === '') return new Money(0);
  if (value instanceof Money) return value;
  try {
    return new Money(typeof value === 'number' ? value.toString() : value.trim());
  } catch {
    return new Money(0);
  }
}

/** Decimal → API uchun 2 xonali satr ("-0.00" → "0.00"). */
export function toMoneyString(value: string | MoneyValue | null | undefined): string {
  const s = dec(value).toFixed(2, Decimal.ROUND_HALF_UP);
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
}

/** Foydalanuvchi kiritgan matnni normallashtiradi: bo'shliqlar olinadi, vergul nuqtaga. */
export function normalizeMoneyInput(input: string): string {
  return input.replace(/[\s  ]/g, '').replace(',', '.');
}

export function isValidMoneyInput(input: string): boolean {
  return MONEY_INPUT_PATTERN.test(normalizeMoneyInput(input));
}

/** Kiritilgan matnni API satriga aylantiradi; noto'g'ri bo'lsa null. */
export function parseMoneyInput(input: string): string | null {
  const s = normalizeMoneyInput(input);
  if (!MONEY_INPUT_PATTERN.test(s)) return null;
  return toMoneyString(s);
}

export function sumMoney(values: Array<string | MoneyValue | null | undefined>): string {
  return toMoneyString(values.reduce<MoneyValue>((acc, v) => acc.plus(dec(v)), new Money(0)));
}

export function subMoney(a: string | MoneyValue, ...rest: Array<string | MoneyValue>): string {
  return toMoneyString(rest.reduce<MoneyValue>((acc, v) => acc.minus(dec(v)), dec(a)));
}

export function mulMoney(a: string | MoneyValue, qty: number | string): string {
  return toMoneyString(dec(a).times(dec(String(qty))));
}

export function cmpMoney(a: string | MoneyValue, b: string | MoneyValue): -1 | 0 | 1 {
  return dec(a).comparedTo(dec(b)) as -1 | 0 | 1;
}

export const isZero = (v: string | MoneyValue | null | undefined): boolean => dec(v).isZero();
export const isPositive = (v: string | MoneyValue | null | undefined): boolean =>
  dec(v).greaterThan(0);
export const isNegative = (v: string | MoneyValue | null | undefined): boolean =>
  dec(v).lessThan(0);

const NBSP = ' ';

/**
 * Ming ajratuvchi (bo'shliq) bilan formatlaydi: "1234567.5" → "1 234 567.50".
 * `scale` — kasr xonalar soni (pul 2, kurs/birlik narxi 4). `trimZeros` — ".00" ni olib tashlash.
 */
export function formatNumber(
  value: string | number | MoneyValue | null | undefined,
  scale = 2,
  trimZeros = false,
): string {
  const fixed = dec(value).toFixed(scale, Decimal.ROUND_HALF_UP);
  const negative = fixed.startsWith('-') && !/^-0(\.0+)?$/.test(fixed);
  const unsigned = fixed.replace(/^-/, '');
  const [intPart = '0', frac = ''] = unsigned.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  const fraction = trimZeros && /^0*$/.test(frac) ? '' : frac ? `.${frac}` : '';
  return `${negative ? '-' : ''}${grouped}${fraction}`;
}

/** Valyuta belgisi bilan: UZS → "144 000 so'm", USD → "$1 250.50". */
export function formatMoney(
  value: string | MoneyValue | null | undefined,
  currency: Currency,
  labels: { UZS: string; USD: string } = { UZS: "so'm", USD: '$' },
): string {
  if (currency === 'USD') {
    const n = formatNumber(value, 2);
    return n.startsWith('-') ? `-${labels.USD}${n.slice(1)}` : `${labels.USD}${n}`;
  }
  return `${formatNumber(value, 2, true)}${NBSP}${labels.UZS}`;
}
