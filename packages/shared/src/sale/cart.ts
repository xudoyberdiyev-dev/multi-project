import { cmpMoney, dec, isPositive, Money, toMoneyString, type MoneyValue } from '../money';
import type {
  BarcodeLookup,
  Currency,
  LineMode,
  PackOpeningNeed,
  PaymentLine,
  PaymentMethod,
  SaleInput,
  SaleKind,
  SaleLineInput,
  SizeQuantity,
  UnitKind,
} from '../api-types';

/**
 * Savat modeli (S-21..S-25) va `POST /sales/preview` / `POST /sales` so'rovini qurish.
 * Narx va summalar serverdan (preview) keladi; mijoz faqat tanlovni saqlaydi va to'lov
 * taqsimotini tekshiradi.
 */

export interface CartProduct {
  id: string;
  name: string;
  article: string;
  color: string;
  unitKind: UnitKind;
}

interface ItemBase {
  /** Savatdagi qatorning lokal identifikatori. */
  key: string;
  product: CartProduct;
  /** Qator chegirmasi (butun qator uchun summa), bo'sh — yo'q. */
  discount: string;
}

export type CartItem =
  | (ItemBase & { mode: 'FULL_PACK'; quantity: number })
  | (ItemBase & { mode: 'HALF_PACK'; sizes: SizeQuantity[] })
  | (ItemBase & { mode: 'UNIT'; size: string; quantity: number })
  | (ItemBase & { mode: 'PIECE'; size: string; quantity: number });

export interface PaymentDraft {
  method: PaymentMethod;
  amount: string;
}

export interface SaleDraft {
  saleKind: SaleKind;
  locationId: string;
  customerId: string | null;
  currency: Currency;
  items: CartItem[];
  /** Butun savdoga chegirma (summa). */
  discount: string;
  payments: PaymentDraft[];
  dueDate: string | null;
  note: string;
  /** Juft sotuvida qadoq ochishga rozilik (`allowPackOpening`). */
  allowPackOpening: boolean;
}

export function emptyDraft(locationId = '', saleKind: SaleKind = 'RETAIL'): SaleDraft {
  return {
    saleKind,
    locationId,
    customerId: null,
    currency: 'UZS',
    items: [],
    discount: '',
    payments: [{ method: 'CASH', amount: '' }],
    dueDate: null,
    note: '',
    allowPackOpening: false,
  };
}

/** Qatordagi juft/dona soni (HALF_PACK — tanlangan o'lchamlar yig'indisi). */
export function itemQuantity(item: CartItem): number {
  return item.mode === 'HALF_PACK' ? item.sizes.reduce((s, x) => s + x.quantity, 0) : item.quantity;
}

/** Bir xil tovar/usul/o'lcham qatorini qo'shganda miqdor oshadi, yangi qator yaratilmaydi. */
export function addItem(items: CartItem[], item: CartItem): CartItem[] {
  if (item.mode !== 'HALF_PACK') {
    const idx = items.findIndex(
      (x) =>
        x.mode === item.mode &&
        x.product.id === item.product.id &&
        (x.mode === 'FULL_PACK' ||
          (x as { size: string }).size === (item as { size?: string }).size),
    );
    if (idx >= 0) {
      const existing = items[idx]!;
      if (existing.mode !== 'HALF_PACK') {
        const merged = { ...existing, quantity: existing.quantity + item.quantity } as CartItem;
        return items.map((x, i) => (i === idx ? merged : x));
      }
    }
  }
  return [...items, item];
}

/**
 * Skanerlangan shtrix-kod (`GET /products/barcode/{code}`) → savat qatori, miqdor 1:
 * PACK → to'liq qadoq, qadoqli tovarning UNIT → juft (o'lcham bilan), donali tovar → dona.
 * To'g'ridan-to'g'ri qo'shib bo'lmasa (tovar sotuvdan olingan, o'lcham noma'lum yoki o'chirilgan)
 * null — UI tovarni oddiy tanlov oynasida ochadi.
 */
export function itemFromBarcode(lookup: BarcodeLookup, key: string): CartItem | null {
  const { product: p, match } = lookup;
  if (!p.isActive) return null;
  const base = {
    key,
    product: { id: p.id, name: p.name, article: p.article, color: p.color, unitKind: p.unitKind },
    discount: '',
  };
  if (p.unitKind === 'PACKED') {
    if (match.unit === 'PACK') return { ...base, mode: 'FULL_PACK', quantity: 1 };
    return match.size ? { ...base, mode: 'UNIT', size: match.size, quantity: 1 } : null;
  }
  if (match.unit !== 'UNIT') return null;
  const sizes = p.sizes.filter((s) => s.isActive).map((s) => s.size);
  if (sizes.length ? !sizes.includes(match.size) : match.size !== '') return null;
  return { ...base, mode: 'PIECE', size: match.size, quantity: 1 };
}

const moneyOrUndefined = (v: string): string | undefined => {
  if (!v.trim()) return undefined;
  const d = dec(v);
  return d.isZero() ? undefined : toMoneyString(d);
};

/**
 * Savat qatorlari → API qatorlari, bir xil tartibda (preview `lineIndex` = savat indeksi).
 * Yarim qadoq — bitta qator, tanlangan o'lchamlar `items` da; chegirma — `discount`.
 */
export function buildLines(items: CartItem[]): SaleLineInput[] {
  return items.map((item) => {
    const discount = moneyOrUndefined(item.discount);
    const extra = discount ? { discount } : {};
    switch (item.mode) {
      case 'HALF_PACK':
        return {
          productId: item.product.id,
          mode: 'HALF_PACK' as LineMode,
          items: item.sizes
            .filter((s) => s.quantity > 0)
            .map((s) => ({ size: s.size, quantity: s.quantity })),
          ...extra,
        };
      case 'FULL_PACK':
        return { productId: item.product.id, mode: item.mode, quantity: item.quantity, ...extra };
      default:
        return {
          productId: item.product.id,
          mode: item.mode,
          quantity: item.quantity,
          size: item.size,
          ...extra,
        };
    }
  });
}

export function buildPayments(draft: SaleDraft): PaymentLine[] {
  return draft.payments
    .filter((p) => isPositive(p.amount))
    .map((p) => ({ method: p.method, currency: draft.currency, amount: toMoneyString(p.amount) }));
}

/** Savat → `SaleInput` (preview va tasdiqlash uchun bir xil). */
export function buildSaleRequest(draft: SaleDraft): SaleInput {
  const discount = moneyOrUndefined(draft.discount);
  return {
    saleKind: draft.saleKind,
    locationId: draft.locationId || null,
    customerId: draft.customerId,
    currency: draft.currency,
    lines: buildLines(draft.items),
    ...(discount ? { discount } : {}),
    payments: buildPayments(draft),
    dueDate: draft.dueDate || null,
    note: draft.note.trim() || null,
    allowPackOpening: draft.allowPackOpening,
  };
}

/** Preview: juft sotuvi uchun tasdiq kerak bo'lgan qadoq ochishlar (yarim qadoq — tasdiqsiz). */
export function packOpeningState(openings: PackOpeningNeed[]): {
  needsConfirmation: boolean;
  forbidden: boolean;
} {
  const confirm = openings.filter((o) => o.requiresConfirmation);
  return {
    needsConfirmation: confirm.length > 0,
    forbidden: confirm.some((o) => !o.allowed),
  };
}

export type SplitError = 'INVALID_AMOUNT' | 'OVERPAID' | 'CUSTOMER_REQUIRED' | 'EMPTY_CART';

export interface PaymentSplit {
  ok: boolean;
  /** To'lovlar yig'indisi. */
  paid: string;
  /** Qarzga yoziladigan qism = jami − avans − to'lovlar. */
  debt: string;
  /** Hali taqsimlanmagan qism (qarz bilan bir xil, ko'rsatish uchun). */
  remaining: string;
  errors: SplitError[];
}

/**
 * To'lov taqsimoti (FR-SAV-09, FR-SAV-10, FR-SAV-02): to'lovlar + avans + qarz = jami.
 * Qarz manfiy bo'lolmaydi (ortiqcha to'lov); qarz > 0 bo'lsa mijoz majburiy; ulgurjida ham.
 */
export function validatePaymentSplit(input: {
  total: string;
  advanceUsed: string;
  payments: PaymentDraft[];
  customerId: string | null;
  saleKind: SaleKind;
  hasItems: boolean;
}): PaymentSplit {
  const errors: SplitError[] = [];
  let paid: MoneyValue = new Money(0);
  for (const p of input.payments) {
    if (!p.amount.trim()) continue;
    const d = dec(p.amount);
    if (!/^\d{1,16}(\.\d{1,2})?$/.test(p.amount.trim()) || d.isNegative()) {
      errors.push('INVALID_AMOUNT');
      continue;
    }
    paid = paid.plus(d);
  }
  const debt = dec(input.total).minus(dec(input.advanceUsed)).minus(paid);
  if (!input.hasItems) errors.push('EMPTY_CART');
  if (debt.isNegative()) errors.push('OVERPAID');
  if (!input.customerId && (input.saleKind === 'WHOLESALE' || debt.greaterThan(0))) {
    errors.push('CUSTOMER_REQUIRED');
  }
  const debtStr = debt.isNegative() ? '0.00' : toMoneyString(debt);
  return {
    ok: errors.length === 0,
    paid: toMoneyString(paid),
    debt: debtStr,
    remaining: debtStr,
    errors: [...new Set(errors)],
  };
}

/** "Qolganini shu usulda" — tanlangan to'lov qatoriga qolgan summani qo'shadi. */
export function fillRemaining(
  payments: PaymentDraft[],
  index: number,
  total: string,
  advanceUsed: string,
): PaymentDraft[] {
  const others = payments.reduce(
    (acc, p, i) => (i === index || !p.amount.trim() ? acc : acc.plus(dec(p.amount))),
    new Money(0),
  );
  const rest = dec(total).minus(dec(advanceUsed)).minus(others);
  const amount = rest.isNegative() ? '0.00' : toMoneyString(rest);
  return payments.map((p, i) => (i === index ? { ...p, amount } : p));
}

export function isOverpaid(total: string, advanceUsed: string, paid: string): boolean {
  return cmpMoney(paid, dec(total).minus(dec(advanceUsed))) > 0;
}
