import { Prisma } from '@prisma/client';
import {
  formatMoney,
  formatUnit,
  isMoneyString,
  isNegativeMoney,
  wholesaleUnitPrice,
} from './money';

describe('money', () => {
  describe('formatMoney', () => {
    it('renders exactly two decimals', () => {
      expect(formatMoney('144000')).toBe('144000.00');
      expect(formatMoney('144000.5')).toBe('144000.50');
      expect(formatMoney(new Prisma.Decimal('0'))).toBe('0.00');
    });

    it('keeps large values exact (no float)', () => {
      expect(formatMoney('9999999999999999.99')).toBe('9999999999999999.99');
      expect(formatMoney(new Prisma.Decimal('1234567890123456.01'))).toBe('1234567890123456.01');
    });

    it('rounds half up', () => {
      expect(formatMoney('1.005')).toBe('1.01');
      expect(formatMoney('1.004')).toBe('1.00');
      expect(formatMoney('-1.005')).toBe('-1.01');
    });

    it('normalizes negative zero and passes null through', () => {
      expect(formatMoney('-0')).toBe('0.00');
      expect(formatMoney(null)).toBeNull();
      expect(formatMoney(undefined)).toBeNull();
    });
  });

  describe('formatUnit', () => {
    it('renders exactly four decimals', () => {
      expect(formatUnit('12600')).toBe('12600.0000');
      expect(formatUnit('0.12345')).toBe('0.1235');
    });
  });

  describe('wholesaleUnitPrice', () => {
    it('divides pack price by total units with 4 decimals, half up', () => {
      expect(wholesaleUnitPrice('100000.00', 15)).toBe('6666.6667');
      expect(wholesaleUnitPrice('144000.00', 12)).toBe('12000.0000');
      expect(wholesaleUnitPrice('0.01', 3)).toBe('0.0033');
      expect(wholesaleUnitPrice('9999999999999999.99', 7)).toBe('1428571428571428.5700');
    });

    it('returns null when not computable', () => {
      expect(wholesaleUnitPrice(null, 12)).toBeNull();
      expect(wholesaleUnitPrice('100.00', null)).toBeNull();
      expect(wholesaleUnitPrice('100.00', 0)).toBeNull();
    });
  });

  describe('isMoneyString', () => {
    it.each(['0', '1', '144000.00', '-5.5', '1234567890123456.99'])('accepts %s', (v) => {
      expect(isMoneyString(v)).toBe(true);
    });

    it.each([144000, 1.5, '', '1.234', '1e5', '12345678901234567', ' 1', '1,00', '+1', '.5', null])(
      'rejects %p',
      (v) => {
        expect(isMoneyString(v)).toBe(false);
      },
    );
  });

  it('detects negative amounts', () => {
    expect(isNegativeMoney('-0.01')).toBe(true);
    expect(isNegativeMoney('-0')).toBe(false);
    expect(isNegativeMoney('0.01')).toBe(false);
  });
});
