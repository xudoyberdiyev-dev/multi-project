import { Currency, Prisma } from '@prisma/client';
import { Dec, MONEY_SCALE, UNIT_SCALE } from './money';

type DecimalInput = Prisma.Decimal | string | number;
type D = InstanceType<typeof Dec>;

const dec = (v: DecimalInput): D => new Dec(v.toString());

/**
 * Summani bir valyutadan boshqasiga o'tkazadi (FR-HIS-04): `rate` — 1 USD necha so'm
 * (hujjat kunidagi kurs). Natija yaxlitlanmaydi — chaqiruvchi kerakli xonagacha yaxlitlaydi.
 *
 * Tannarxni hujjat valyutasiga o'tkazish faqat shu funksiya orqali.
 */
export function convertAmount(
  amount: DecimalInput,
  from: Currency,
  to: Currency,
  rate: DecimalInput,
): D {
  const value = dec(amount);
  if (from === to) return value;
  const r = dec(rate);
  if (r.lte(0)) throw new Error('Exchange rate must be positive');
  if (from === Currency.USD && to === Currency.UZS) return value.mul(r);
  if (from === Currency.UZS && to === Currency.USD) return value.div(r);
  throw new Error(`Unsupported conversion ${from} → ${to}`);
}

/**
 * `quantity × unitCost` (partiya valyutasida) → hujjat valyutasidagi tannarx, 2 xona (HALF_UP).
 */
export function costInCurrency(
  quantity: number,
  unitCost: DecimalInput,
  from: Currency,
  to: Currency,
  rate: DecimalInput,
): D {
  return convertAmount(dec(unitCost).mul(quantity), from, to, rate).toDecimalPlaces(
    MONEY_SCALE,
    Dec.ROUND_HALF_UP,
  );
}

/** Birlik tannarxi = qadoq narxi / qadoqdagi juftlar, 4 xona HALF_UP (FR-OMB-09). */
export function unitCostOf(packCost: DecimalInput, unitsPerPack: number): D {
  if (!Number.isInteger(unitsPerPack) || unitsPerPack <= 0) {
    throw new Error('unitsPerPack must be a positive integer');
  }
  return dec(packCost).div(unitsPerPack).toDecimalPlaces(UNIT_SCALE, Dec.ROUND_HALF_UP);
}

/** Pul summasini 2 xonaga yaxlitlaydi. */
export function roundMoney(value: DecimalInput): D {
  return dec(value).toDecimalPlaces(MONEY_SCALE, Dec.ROUND_HALF_UP);
}

export { dec };
