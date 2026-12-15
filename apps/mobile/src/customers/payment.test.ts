import type { CustomerBalance } from '@multishop/shared/api-types';
import {
  buildCustomerPayment,
  defaultDebtCurrency,
  exceedsDebt,
  type PaymentFormValues,
} from './payment';

const balances: CustomerBalance[] = [
  { currency: 'UZS', debt: '0.00', advance: '0.00' },
  { currency: 'USD', debt: '120.50', advance: '0.00' },
];
const v = (o: Partial<PaymentFormValues> = {}): PaymentFormValues => ({
  debtCurrency: 'USD',
  payCurrency: 'USD',
  method: 'CASH',
  amount: '100',
  note: '',
  ...o,
});

describe('customer payment', () => {
  it('defaults to the first currency with debt', () => {
    expect(defaultDebtCurrency(balances)).toBe('USD');
    expect(defaultDebtCurrency([])).toBe('UZS');
  });

  it('builds the request with money as a normalized string', () => {
    expect(buildCustomerPayment('c1', v({ amount: '1 250,5', note: '  naqd  ' }))).toEqual({
      customerId: 'c1',
      currency: 'USD',
      payments: [{ method: 'CASH', currency: 'USD', amount: '1250.50' }],
      note: 'naqd',
    });
  });

  it('allows paying a USD debt in UZS (converted by the server at the document rate)', () => {
    expect(
      buildCustomerPayment('c1', v({ payCurrency: 'UZS', amount: '1500000', method: 'CARD' })),
    ).toMatchObject({
      currency: 'USD',
      payments: [{ method: 'CARD', currency: 'UZS', amount: '1500000.00' }],
      note: null,
    });
  });

  it('rejects zero, negative and malformed amounts', () => {
    expect(buildCustomerPayment('c1', v({ amount: '0' }))).toBeNull();
    expect(buildCustomerPayment('c1', v({ amount: '-5' }))).toBeNull();
    expect(buildCustomerPayment('c1', v({ amount: '1.234' }))).toBeNull();
    expect(buildCustomerPayment('c1', v({ amount: 'abc' }))).toBeNull();
  });

  it('flags payments larger than the debt in the same currency', () => {
    expect(exceedsDebt(v({ amount: '120.50' }), balances)).toBe(false);
    expect(exceedsDebt(v({ amount: '120.51' }), balances)).toBe(true);
    expect(exceedsDebt(v({ payCurrency: 'UZS', amount: '9999999' }), balances)).toBe(false);
  });
});
