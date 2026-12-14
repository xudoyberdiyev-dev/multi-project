import { cmpMoney, dec, isPositive, Money, toMoneyString, type MoneyValue } from '@/lib/money';
import type {
  Currency,
  LineMode,
  PaymentLine,
  PaymentMethod,
  SaleInput,
  SaleKind,
  SaleLineInput,
  SizeQuantity,
  UnitKind,
} from '@/lib/api/types';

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
  discountTotal: string;
  payments: PaymentDraft[];
  dueDate: string | null;
  note: string;
  confirmPackOpen: boolean;
}

export function emptyDraft(locationId = '', saleKind: SaleKind = 'RETAIL'): SaleDraft {
  return {
    saleKind,
    locationId,
    customerId: null,
    currency: 'UZS',
    items: [],
    discountTotal: '',
    payments: [{ method: 'CASH', amount: '' }],
    dueDate: null,
    note: '',
    confirmPackOpen: false,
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

const moneyOrUndefined = (v: string): string | undefined => {
  if (!v.trim()) return undefined;
  const d = dec(v);
  return d.isZero() ? undefined : toMoneyString(d);
};

/**
 * Savat qatorlari → API qatorlari. Yarim qadoq: har tanlangan o'lcham alohida qator, bir xil
 * `lineGroup` bilan (Document.lineGroup, 04-modullar-va-db.md); chegirma guruhning birinchi qatorida.
 * `lineIndexes[i]` — i-savat qatorining birinchi API qatori indeksi (preview javobini moslash uchun).
 */
export function buildLines(items: CartItem[]): { lines: SaleLineInput[]; lineIndexes: number[] } {
  const lines: SaleLineInput[] = [];
  const lineIndexes: number[] = [];
  let group = 0;
  for (const item of items) {
    lineIndexes.push(lines.length);
    const discountAmount = moneyOrUndefined(item.discount);
    if (item.mode === 'HALF_PACK') {
      group += 1;
      const sizes = item.sizes.filter((s) => s.quantity > 0);
      sizes.forEach((s, i) => {
        lines.push({
          productId: item.product.id,
          mode: 'HALF_PACK',
          size: s.size,
          quantity: s.quantity,
          lineGroup: group,
          ...(i === 0 && discountAmount ? { discountAmount } : {}),
        });
      });
      continue;
    }
    const line: SaleLineInput = {
      productId: item.product.id,
      mode: item.mode as LineMode,
      quantity: item.quantity,
      ...(item.mode === 'FULL_PACK' ? {} : { size: item.size }),
      ...(discountAmount ? { discountAmount } : {}),
    };
    lines.push(line);
  }
  return { lines, lineIndexes };
}

export function buildPayments(draft: SaleDraft): PaymentLine[] {
  return draft.payments
    .filter((p) => isPositive(p.amount))
    .map((p) => ({ method: p.method, currency: draft.currency, amount: toMoneyString(p.amount) }));
}

/** Savat → `SaleInput` (preview va tasdiqlash uchun bir xil). */
export function buildSaleRequest(draft: SaleDraft): SaleInput {
  const { lines } = buildLines(draft.items);
  const discountTotal = moneyOrUndefined(draft.discountTotal);
  return {
    saleKind: draft.saleKind,
    locationId: draft.locationId,
    customerId: draft.customerId,
    currency: draft.currency,
    lines,
    ...(discountTotal ? { discountTotal } : {}),
    payments: buildPayments(draft),
    dueDate: draft.dueDate || null,
    note: draft.note.trim() || null,
    confirmPackOpen: draft.confirmPackOpen,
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
