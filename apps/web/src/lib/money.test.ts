import {
  cmpMoney,
  formatMoney,
  formatNumber,
  isValidMoneyInput,
  parseMoneyInput,
  subMoney,
  sumMoney,
  toMoneyString,
  mulMoney,
} from './money';

const nb = (s: string) => s.replace(/ /g, ' ');

describe('money', () => {
  it('sums without float errors', () => {
    expect(sumMoney(['0.10', '0.20'])).toBe('0.30');
    expect(sumMoney(['144000.00', '6666.67', '', null])).toBe('150666.67');
  });

  it('subtracts, multiplies and compares', () => {
    expect(subMoney('100.00', '33.33', '33.33')).toBe('33.34');
    expect(mulMoney('6666.6667', 15)).toBe('100000.00');
    expect(cmpMoney('10.00', '9.99')).toBe(1);
    expect(cmpMoney('10', '10.00')).toBe(0);
  });

  it('rounds half up to 2 places', () => {
    expect(toMoneyString('0.005')).toBe('0.01');
    expect(toMoneyString('2.345')).toBe('2.35');
    expect(toMoneyString('-0.001')).toBe('0.00');
  });

  it('formats with thousands separators', () => {
    expect(formatNumber('1234567.5')).toBe(nb('1 234 567.50'));
    expect(formatNumber('-1234.5')).toBe(nb('-1 234.50'));
    expect(formatNumber('999')).toBe('999.00');
    expect(formatNumber('12345.6789', 4)).toBe(nb('12 345.6789'));
    expect(formatNumber('1000.00', 2, true)).toBe(nb('1 000'));
  });

  it('formats money with currency', () => {
    expect(formatMoney('144000.00', 'UZS')).toBe(nb("144 000 so'm"));
    expect(formatMoney('144000.50', 'UZS')).toBe(nb("144 000.50 so'm"));
    expect(formatMoney('1250.5', 'USD')).toBe(nb('$1 250.50'));
    expect(formatMoney('-12', 'USD')).toBe('-$12.00');
    expect(formatMoney('5', 'UZS', { UZS: 'сўм', USD: '$' })).toBe(nb('5 сўм'));
  });

  it('parses user input', () => {
    expect(parseMoneyInput('1 250,5')).toBe('1250.50');
    expect(parseMoneyInput('100')).toBe('100.00');
    expect(parseMoneyInput('1.234')).toBeNull();
    expect(parseMoneyInput('-5')).toBeNull();
    expect(parseMoneyInput('abc')).toBeNull();
    expect(isValidMoneyInput('12.3')).toBe(true);
    expect(isValidMoneyInput('')).toBe(false);
  });
});
