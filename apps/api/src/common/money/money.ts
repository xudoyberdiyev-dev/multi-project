import { Prisma } from '@prisma/client';

/**
 * Pul bilan ishlash (ADR-015): float yo'q, faqat Decimal.
 * Pul — 2 xona, kurs va birlik tannarxi — 4 xona; yaxlitlash ROUND_HALF_UP.
 */
export const Dec = Prisma.Decimal.clone({ precision: 50, rounding: Prisma.Decimal.ROUND_HALF_UP });
export type DecimalValue = Prisma.Decimal | InstanceType<typeof Dec>;

/** So'rovdagi pul satri: ixtiyoriy minus, 1..16 butun raqam, 0..2 kasr raqam. */
export const MONEY_PATTERN = /^-?\d{1,16}(\.\d{1,2})?$/;

export const MONEY_SCALE = 2;
export const UNIT_SCALE = 4;

type DecimalInput = Prisma.Decimal | string | number;

function toDec(value: DecimalInput): InstanceType<typeof Dec> {
  return new Dec(value.toString());
}

/** Pulni JSON uchun 2 xonali satrga aylantiradi: 144000 → "144000.00". */
export function formatMoney(value: DecimalInput): string;
export function formatMoney(value: DecimalInput | null | undefined): string | null;
export function formatMoney(value: DecimalInput | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return normalizeZero(toDec(value).toFixed(MONEY_SCALE, Dec.ROUND_HALF_UP));
}

/** Kurs yoki birlik narxini 4 xonali satrga aylantiradi. */
export function formatUnit(value: DecimalInput): string;
export function formatUnit(value: DecimalInput | null | undefined): string | null;
export function formatUnit(value: DecimalInput | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return normalizeZero(toDec(value).toFixed(UNIT_SCALE, Dec.ROUND_HALF_UP));
}

/**
 * Ulgurji juft narxi = qadoq narxi / qadoqdagi juftlar soni, 4 xona (ROUND_HALF_UP).
 * Hisoblab bo'lmasa (narx yoki konfiguratsiya yo'q) — null.
 */
export function wholesaleUnitPrice(
  packPrice: DecimalInput | null | undefined,
  totalUnits: number | null | undefined,
): string | null {
  if (packPrice === null || packPrice === undefined) return null;
  if (!totalUnits || totalUnits <= 0 || !Number.isInteger(totalUnits)) return null;
  return formatUnit(toDec(packPrice).div(totalUnits));
}

export function isMoneyString(value: unknown): value is string {
  return typeof value === 'string' && MONEY_PATTERN.test(value);
}

export function isNegativeMoney(value: string): boolean {
  return toDec(value).isNegative() && !toDec(value).isZero();
}

/** "-0.00" ni "0.00" ga keltiradi. */
function normalizeZero(s: string): string {
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
}
