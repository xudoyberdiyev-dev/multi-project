import type {
  Currency,
  CustomerBalance,
  CustomerPaymentInput,
  PaymentMethod,
} from '@multishop/shared/api-types';
import { cmpMoney, isPositive, parseMoneyInput } from '@multishop/shared/money';

export interface PaymentFormValues {
  /** Qaysi valyutadagi qarz yopiladi. */
  debtCurrency: Currency;
  /** To'lov valyutasi (boshqa bo'lsa — hujjat kursi bilan). */
  payCurrency: Currency;
  method: PaymentMethod;
  amount: string;
  note: string;
}

/** Standart: qarzi bor birinchi valyuta (bo'lmasa so'm). */
export function defaultDebtCurrency(balances: CustomerBalance[]): Currency {
  return balances.find((b) => isPositive(b.debt))?.currency ?? 'UZS';
}

/** `POST /customer-payments` tanasi; summa noto'g'ri yoki 0 bo'lsa null. */
export function buildCustomerPayment(
  customerId: string,
  v: PaymentFormValues,
): CustomerPaymentInput | null {
  const amount = parseMoneyInput(v.amount);
  if (!amount || !isPositive(amount)) return null;
  return {
    customerId,
    currency: v.debtCurrency,
    payments: [{ method: v.method, currency: v.payCurrency, amount }],
    note: v.note.trim() || null,
  };
}

/** Bir valyutadagi to'lov qarzdan katta bo'lsa — ortig'i avansga o'tadi (ogohlantirish uchun). */
export function exceedsDebt(v: PaymentFormValues, balances: CustomerBalance[]): boolean {
  if (v.debtCurrency !== v.payCurrency) return false;
  const amount = parseMoneyInput(v.amount);
  const debt = balances.find((b) => b.currency === v.debtCurrency)?.debt ?? '0';
  return !!amount && cmpMoney(amount, debt) > 0;
}
