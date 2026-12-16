import type { BarcodeLookup } from '@multishop/shared/api-types';
import { isApiProblem } from '@multishop/shared/problem';
import type { Endpoints } from '../api/endpoints';

/**
 * Kamera bir kodni soniyasiga bir necha marta "ko'radi". Darvoza: ishlov tugaguncha (`busy`) yangi
 * kodlar qabul qilinmaydi, xuddi shu kod `windowMs` ichida qayta kelsa — e'tiborsiz.
 */
export function createScanGate(windowMs = 2000, now: () => number = Date.now) {
  let busy = false;
  let last: { code: string; at: number } | null = null;
  return {
    /** true — kodni qabul qilish kerak (darvoza yopiladi, `release()` gacha). */
    accept(code: string): boolean {
      if (busy) return false;
      const t = now();
      if (last && last.code === code && t - last.at < windowMs) return false;
      busy = true;
      last = { code, at: t };
      return true;
    },
    release() {
      busy = false;
    },
  };
}

/** `GET /products/barcode/{code}`: 404 → null (kod hech bir tovarda yo'q), boshqa xatolar tashlanadi. */
export async function lookupBarcode(api: Endpoints, code: string): Promise<BarcodeLookup | null> {
  try {
    return await api.catalog.byBarcode(code);
  } catch (e) {
    if (isApiProblem(e) && e.status === 404) return null;
    throw e;
  }
}
