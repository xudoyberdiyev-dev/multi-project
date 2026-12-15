import type {
  LineMode,
  Location,
  PaymentMethod,
  Product,
  SaleKind,
  SalePreview,
  SizeQuantity,
} from '@multishop/shared/api-types';
import { dec, toMoneyString } from '@multishop/shared/money';
import {
  addItem,
  itemQuantity,
  type CartItem,
  type CartProduct,
  type PaymentDraft,
  type SaleDraft,
} from '@multishop/shared/sale/cart';

/**
 * Mobil savat amallari. Narx/summa faqat serverdan (`POST /sales/preview`), bu yerda — tanlov,
 * miqdor va ko'rsatish uchun yordamchilar. So'rov qurish va to'lov taqsimoti — packages/shared.
 */

/** Tovar turiga qarab sotish usullari: qadoqli — butun/yarim qadoq yoki juft; donali — dona. */
export function modesFor(unitKind: Product['unitKind']): LineMode[] {
  return unitKind === 'PACKED' ? ['FULL_PACK', 'HALF_PACK', 'UNIT'] : ['PIECE'];
}

export const activeSizes = (p: Pick<Product, 'sizes'>): string[] =>
  p.sizes.filter((s) => s.isActive).map((s) => s.size);

export function toCartProduct(p: Product): CartProduct {
  return { id: p.id, name: p.name, article: p.article, color: p.color, unitKind: p.unitKind };
}

let seq = 0;
export const nextKey = (): string => `item-${Date.now().toString(36)}-${(seq += 1)}`;

export interface AddSelection {
  mode: LineMode;
  quantity: number;
  size: string;
  sizes: SizeQuantity[];
}

/** Tanlovni savat qatoriga aylantiradi; noto'g'ri bo'lsa null (masalan, o'lcham tanlanmagan). */
export function selectionToItem(
  product: Product,
  s: AddSelection,
  key = nextKey(),
): CartItem | null {
  const base = { key, product: toCartProduct(product), discount: '' };
  switch (s.mode) {
    case 'FULL_PACK':
      return s.quantity > 0 ? { ...base, mode: 'FULL_PACK', quantity: s.quantity } : null;
    case 'HALF_PACK': {
      const sizes = s.sizes.filter((x) => x.quantity > 0);
      return sizes.length ? { ...base, mode: 'HALF_PACK', sizes } : null;
    }
    case 'UNIT':
      return s.quantity > 0 && s.size
        ? { ...base, mode: 'UNIT', size: s.size, quantity: s.quantity }
        : null;
    case 'PIECE': {
      const needsSize = activeSizes(product).length > 0;
      if (s.quantity <= 0 || (needsSize && !s.size)) return null;
      return { ...base, mode: 'PIECE', size: needsSize ? s.size : '', quantity: s.quantity };
    }
  }
}

export function addToDraft(draft: SaleDraft, item: CartItem): SaleDraft {
  return { ...draft, items: addItem(draft.items, item), allowPackOpening: false };
}

/** Miqdorni o'zgartirish (yarim qadoqdan tashqari); 0 — qator o'chiriladi. */
export function setItemQuantity(draft: SaleDraft, key: string, quantity: number): SaleDraft {
  const items = draft.items
    .map((x) => (x.key === key && x.mode !== 'HALF_PACK' ? { ...x, quantity } : x))
    .filter((x) => x.mode === 'HALF_PACK' || x.quantity > 0);
  return { ...draft, items, allowPackOpening: false };
}

export function removeItem(draft: SaleDraft, key: string): SaleDraft {
  return { ...draft, items: draft.items.filter((x) => x.key !== key), allowPackOpening: false };
}

export function setItemDiscount(draft: SaleDraft, key: string, discount: string): SaleDraft {
  return { ...draft, items: draft.items.map((x) => (x.key === key ? { ...x, discount } : x)) };
}

/** Savatdagi jami juft/dona/qadoq (sarlavha uchun). */
export function cartUnits(items: CartItem[]): number {
  return items.reduce((sum, x) => sum + itemQuantity(x), 0);
}

/** Preview qatori savat indeksi bo'yicha (`lineIndex`). */
export function previewLine(preview: SalePreview | undefined, index: number) {
  return preview?.lines.find((l) => l.lineIndex === index);
}

/** Tur o'zgarganda standart joy: chakana — do'kon, ulgurji — ombor; bo'lmasa birinchi faol joy. */
export function defaultLocation(kind: SaleKind, locations: Location[]): string {
  const active = locations.filter((l) => l.isActive);
  const preferred = active.find((l) => l.type === (kind === 'RETAIL' ? 'STORE' : 'WAREHOUSE'));
  return (preferred ?? active[0])?.id ?? '';
}

export function addPayment(payments: PaymentDraft[], method: PaymentMethod): PaymentDraft[] {
  return payments.some((p) => p.method === method)
    ? payments
    : [...payments, { method, amount: '' }];
}

/** Qatorlar summasi (preview) — savatni tekshirish uchun: `subtotal − lineDiscountTotal`. */
export function linesNet(preview: SalePreview): string {
  return toMoneyString(preview.lines.reduce((acc, l) => acc.plus(dec(l.amount)), dec(0)));
}
