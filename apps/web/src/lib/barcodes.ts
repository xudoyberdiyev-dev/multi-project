import type {
  BarcodeLookup,
  BarcodeUnit,
  ProductBarcode,
  UnitKind,
} from '@multishop/shared/api-types';
import { barcodeCandidates, normalizeBarcode, validateBarcode } from '@multishop/shared/barcode';
import { ApiProblem } from '@multishop/shared/problem';

/**
 * Shtrix-kod yordamchilari (Sprint 6): model kartochkasidagi kodlar ro'yxati va skaner qidiruvi.
 * Qoidalar `@multishop/shared/barcode` da (API bilan bir xil); server baribir qayta tekshiradi.
 */

export interface BarcodeDraft {
  code: string;
  unit: BarcodeUnit;
  size: string;
}

export type BarcodeDraftError =
  | 'catalog.barcodeInvalid'
  | 'catalog.barcodeCheckDigit'
  | 'catalog.barcodeDuplicate'
  | 'catalog.barcodeSizeRequired'
  | 'catalog.barcodePackOnly';

export const emptyBarcode = (unitKind: UnitKind): BarcodeDraft => ({
  code: '',
  unit: unitKind === 'PACKED' ? 'PACK' : 'UNIT',
  size: '',
});

export const toDrafts = (barcodes: ProductBarcode[] | undefined): BarcodeDraft[] =>
  (barcodes ?? []).map((b) => ({ code: b.code, unit: b.unit, size: b.size }));

/** Har qator uchun xato kaliti yoki null; bo'sh kodli qatorlar e'tiborsiz (yuborilmaydi). */
export function barcodeDraftErrors(
  drafts: BarcodeDraft[],
  unitKind: UnitKind,
): (BarcodeDraftError | null)[] {
  const owner = new Map<string, number>();
  return drafts.map((d, i) => {
    if (!d.code.trim()) return null;
    const check = validateBarcode(d.code);
    if (!check.ok) {
      return check.error === 'CHECK_DIGIT' ? 'catalog.barcodeCheckDigit' : 'catalog.barcodeInvalid';
    }
    if (d.unit === 'PACK' && unitKind !== 'PACKED') return 'catalog.barcodePackOnly';
    if (d.unit === 'UNIT' && unitKind === 'PACKED' && !d.size.trim()) {
      return 'catalog.barcodeSizeRequired';
    }
    let dup = false;
    for (const c of barcodeCandidates(d.code)) {
      const other = owner.get(c);
      if (other !== undefined && other !== i) dup = true;
      owner.set(c, i);
    }
    return dup ? 'catalog.barcodeDuplicate' : null;
  });
}

/** API uchun: bo'sh qatorlar tashlanadi, kod normallashtiriladi, PACK — o'lchamsiz. */
export function toBarcodeInput(drafts: BarcodeDraft[]): ProductBarcode[] {
  return drafts
    .filter((d) => d.code.trim())
    .map((d) => ({
      code: normalizeBarcode(d.code),
      unit: d.unit,
      size: d.unit === 'PACK' ? '' : d.size.trim(),
    }));
}

/** `GET /products/barcode/{code}`: 404 → null (topilmadi), qolgan xatolar tashlanadi. */
export async function lookupOrNull(
  code: string,
  fetcher: (code: string) => Promise<BarcodeLookup>,
): Promise<BarcodeLookup | null> {
  try {
    return await fetcher(code);
  } catch (e) {
    if (e instanceof ApiProblem && e.status === 404) return null;
    throw e;
  }
}
