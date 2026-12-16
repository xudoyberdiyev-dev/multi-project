/**
 * Shtrix-kod qoidalari (docs/sprint-6.md) — `packages/shared/src/barcode.ts` ning aynan nusxasi
 * (API @multishop/shared ga bog'lanmagan, translit.ts dagi kabi). `barcode-rules.spec.ts` ikkala
 * faylning natijalari bir xilligini tekshiradi — birini o'zgartirsangiz, ikkinchisini ham o'zgartiring.
 *
 * Qabul qilinadigan kodlar (bo'sh joylar olib tashlanadi, harflar katta harfga o'tadi):
 *  1. GTIN — faqat raqamlar, uzunligi 8 (EAN-8 yoki UPC-E), 12 (UPC-A), 13 (EAN-13) yoki
 *     14 (GTIN-14); oxirgi raqam — nazorat raqami (mod 10, 3-1 vaznlar) va u to'g'ri bo'lishi shart.
 *  2. Ichki kod — 4..32 belgi, faqat `A-Z`, `0-9` va `-`. Faqat raqamdan iborat va uzunligi
 *     8/12/13/14 bo'lgan kod har doim GTIN deb tekshiriladi (nazorat raqami xatosi — skaner yoki
 *     qo'lda kiritishdagi xato), boshqa uzunlikdagi raqamli kodlar (masalan 6 yoki 10 raqam) — ichki kod.
 */

export type BarcodeKind = 'EAN8' | 'UPCE' | 'UPCA' | 'EAN13' | 'GTIN14' | 'INTERNAL';

export type BarcodeError = 'EMPTY' | 'CHECK_DIGIT' | 'FORMAT';

export type BarcodeCheck =
  { ok: true; code: string; kind: BarcodeKind } | { ok: false; code: string; error: BarcodeError };

const GTIN_LENGTHS: Record<number, BarcodeKind> = {
  8: 'EAN8',
  12: 'UPCA',
  13: 'EAN13',
  14: 'GTIN14',
};
const INTERNAL_RE = /^[A-Z0-9-]{4,32}$/;
const DIGITS_RE = /^\d+$/;

/** Bo'sh joylarni olib tashlaydi va katta harfga o'tkazadi (skaner ba'zan oxiriga \r/\n qo'shadi). */
export function normalizeBarcode(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase();
}

/** GTIN nazorat raqami: o'ngdan chapga 3,1,3,1... vaznlar, yig'indi + nazorat raqami ≡ 0 (mod 10). */
export function isValidGtin(digits: string): boolean {
  if (!DIGITS_RE.test(digits) || digits.length < 2) return false;
  let sum = 0;
  const body = digits.slice(0, -1);
  for (let i = 0; i < body.length; i += 1) {
    const d = body.charCodeAt(body.length - 1 - i) - 48;
    sum += i % 2 === 0 ? d * 3 : d;
  }
  const check = (10 - (sum % 10)) % 10;
  return check === digits.charCodeAt(digits.length - 1) - 48;
}

/** UPC-E (8 raqam, 0 yoki 1 bilan boshlanadi) → UPC-A (12 raqam); noto'g'ri bo'lsa null. */
export function upcEToUpcA(upce: string): string | null {
  if (!/^[01]\d{7}$/.test(upce)) return null;
  const ns = upce[0]!;
  const d = upce.slice(1, 7);
  const check = upce[7]!;
  const last = d[5]!;
  let body: string;
  if (last === '0' || last === '1' || last === '2') {
    body = `${d.slice(0, 2)}${last}0000${d.slice(2, 5)}`;
  } else if (last === '3') {
    body = `${d.slice(0, 3)}00000${d.slice(3, 5)}`;
  } else if (last === '4') {
    body = `${d.slice(0, 4)}00000${d[4]}`;
  } else {
    body = `${d.slice(0, 5)}0000${last}`;
  }
  return `${ns}${body}${check}`;
}

/**
 * UPC-A → UPC-E (siqilgan) ko'rinishlari: qaysi qoida bilan siqilsa ham, qayta ochilganda aynan
 * shu UPC-A chiqadigan barcha variantlar (ba'zan ikkita). Siqib bo'lmasa — [].
 */
export function upcAToUpcE(upca: string): string[] {
  if (!/^[01]\d{11}$/.test(upca)) return [];
  const ns = upca[0]!;
  const m = upca.slice(1, 6);
  const p = upca.slice(6, 11);
  const check = upca[11]!;
  const bodies = [
    `${m.slice(0, 2)}${p.slice(2, 5)}${m[2]}`,
    `${m.slice(0, 3)}${p.slice(3, 5)}3`,
    `${m.slice(0, 4)}${p[4]}4`,
    `${m}${p[4]}`,
  ];
  const out: string[] = [];
  for (const body of bodies) {
    const e = `${ns}${body}${check}`;
    if (upcEToUpcA(e) === upca && !out.includes(e)) out.push(e);
  }
  return out;
}

/** Kodni tekshiradi; `code` — normallashtirilgan ko'rinish (saqlash va qidirish shu bilan). */
export function validateBarcode(raw: string): BarcodeCheck {
  const code = normalizeBarcode(raw);
  if (!code) return { ok: false, code, error: 'EMPTY' };
  const gtinKind = DIGITS_RE.test(code) ? GTIN_LENGTHS[code.length] : undefined;
  if (gtinKind) {
    if (isValidGtin(code)) return { ok: true, code, kind: gtinKind };
    if (code.length === 8) {
      const upca = upcEToUpcA(code);
      if (upca && isValidGtin(upca)) return { ok: true, code, kind: 'UPCE' };
    }
    return { ok: false, code, error: 'CHECK_DIGIT' };
  }
  if (INTERNAL_RE.test(code)) return { ok: true, code, kind: 'INTERNAL' };
  return { ok: false, code, error: 'FORMAT' };
}

export const isBarcode = (raw: string): boolean => validateBarcode(raw).ok;

/**
 * Qidirish uchun teng kuchli ko'rinishlar. Skanerlar bir xil kodni turlicha beradi: iOS UPC-A ni
 * boshida 0 bilan EAN-13 qilib, ba'zi skanerlar UPC-E ni qisqa shaklda, GTIN-14 — boshida nollar
 * bilan. Shuning uchun GTIN kodlar 14 xonagacha nollar bilan to'ldirilib, 8/12/13/14 uzunlikdagi
 * barcha ko'rinishlari (kesilgan qism faqat nollardan iborat bo'lsa) qaytariladi. Noto'g'ri kod — [].
 */
export function barcodeCandidates(raw: string): string[] {
  const check = validateBarcode(raw);
  if (!check.ok) return [];
  if (check.kind === 'INTERNAL') return [check.code];
  const out = new Set<string>([check.code]);
  const forms = check.kind === 'UPCE' ? [] : [check.code];
  // 8 raqamli kod EAN-8 ham, UPC-E ham bo'lishi mumkin — ikkala talqin ham qidiriladi.
  const upca = check.code.length === 8 ? upcEToUpcA(check.code) : null;
  if (upca && isValidGtin(upca)) forms.push(upca);
  for (const form of forms) {
    const gtin14 = form.padStart(14, '0');
    for (const len of [14, 13, 12, 8]) {
      if (/^0*$/.test(gtin14.slice(0, 14 - len))) out.add(gtin14.slice(14 - len));
    }
    // UPC-A siqilgan UPC-E shaklida saqlangan bo'lishi mumkin.
    if (gtin14.startsWith('00')) for (const e of upcAToUpcE(gtin14.slice(2))) out.add(e);
  }
  return [...out];
}
