import { Injectable } from '@nestjs/common';
import { Currency } from '@prisma/client';

export const CBU_RATE_CLIENT = Symbol('CBU_RATE_CLIENT');

export interface CbuRate {
  /** Kurs kuchga kirgan sana, `YYYY-MM-DD`. */
  date: string;
  currency: Currency;
  /** 1 birlik valyuta = rate so'm, o'nli satr. */
  rate: string;
}

/** O'zbekiston Markaziy banki kursi (FR-HIS-01). Testlarda soxta implementatsiya beriladi. */
export interface CbuRateClient {
  fetchUsdRate(date: string): Promise<CbuRate>;
}

export const CBU_URL = (date: string): string =>
  `https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/${date}/`;

const DECIMAL_RE = /^\d{1,12}(\.\d{1,8})?$/;
const CBU_DATE_RE = /^(\d{2})\.(\d{2})\.(\d{4})$/;

/**
 * CBU JSON javobini tekshiradi: `[{ Ccy: "USD", Nominal: "1", Rate: "12850.12", Date: "12.12.2026" }]`.
 * Noto'g'ri bo'lsa xato tashlaydi.
 */
export function parseCbuResponse(body: unknown): CbuRate {
  if (!Array.isArray(body) || body.length === 0) {
    throw new Error('CBU response is not a non-empty array');
  }
  const item = (body as unknown[]).find(
    (x) => typeof x === 'object' && x !== null && (x as Record<string, unknown>).Ccy === 'USD',
  ) as Record<string, unknown> | undefined;
  if (!item) throw new Error('CBU response has no USD item');

  const rate = typeof item.Rate === 'string' ? item.Rate.trim() : '';
  if (!DECIMAL_RE.test(rate) || /^0+(\.0+)?$/.test(rate)) {
    throw new Error(`CBU rate is invalid: ${String(item.Rate)}`);
  }
  const nominal = item.Nominal === undefined ? '1' : String(item.Nominal).trim();
  if (nominal !== '1') throw new Error(`Unexpected CBU nominal for USD: ${nominal}`);

  const m = typeof item.Date === 'string' ? CBU_DATE_RE.exec(item.Date.trim()) : null;
  if (!m) throw new Error(`CBU date is invalid: ${String(item.Date)}`);
  const [, dd, mm, yyyy] = m;
  const date = `${yyyy}-${mm}-${dd}`;
  if (Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    throw new Error(`CBU date is invalid: ${String(item.Date)}`);
  }
  return { date, currency: Currency.USD, rate };
}

/** Haqiqiy HTTP implementatsiya (Node 22 `fetch`, 10 soniya timeout). */
@Injectable()
export class HttpCbuRateClient implements CbuRateClient {
  async fetchUsdRate(date: string): Promise<CbuRate> {
    const res = await fetch(CBU_URL(date), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`CBU responded with HTTP ${res.status}`);
    return parseCbuResponse(await res.json());
  }
}
