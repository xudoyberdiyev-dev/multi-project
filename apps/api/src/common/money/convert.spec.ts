import { Currency } from '@prisma/client';
import { convertAmount, costInCurrency, roundMoney, unitCostOf } from './convert';

describe('currency conversion', () => {
  it('keeps the amount when currencies match', () => {
    expect(convertAmount('100.50', Currency.UZS, Currency.UZS, '12800').toString()).toBe('100.5');
    expect(convertAmount('7', Currency.USD, Currency.USD, '12800').toString()).toBe('7');
  });

  it('USD → UZS multiplies, UZS → USD divides by the document-day rate', () => {
    expect(convertAmount('2.5', Currency.USD, Currency.UZS, '12850.4321').toFixed(4)).toBe(
      '32126.0803',
    );
    expect(convertAmount('25700', Currency.UZS, Currency.USD, '12850').toString()).toBe('2');
  });

  it('rejects a non-positive rate', () => {
    expect(() => convertAmount('1', Currency.USD, Currency.UZS, '0')).toThrow();
  });

  it('costInCurrency = quantity × unitCost converted, rounded half-up to 2 dp', () => {
    // 3 × 6666.6667 = 20000.0001 → 20000.00
    expect(costInCurrency(3, '6666.6667', Currency.UZS, Currency.UZS, '12800').toFixed(2)).toBe(
      '20000.00',
    );
    // 5 × 1.2345 USD × 12800.5 = 79011.08625 → 79011.09
    expect(costInCurrency(5, '1.2345', Currency.USD, Currency.UZS, '12800.5').toFixed(2)).toBe(
      '79011.09',
    );
  });

  it('unitCostOf divides pack cost by units with 4 dp half-up', () => {
    expect(unitCostOf('100000.00', 15).toFixed(4)).toBe('6666.6667');
    expect(unitCostOf('10.00', 3).toFixed(4)).toBe('3.3333');
    expect(unitCostOf('0.05', 8).toFixed(4)).toBe('0.0063');
    expect(() => unitCostOf('1', 0)).toThrow();
  });

  it('roundMoney rounds half up', () => {
    expect(roundMoney('1.005').toFixed(2)).toBe('1.01');
  });
});
