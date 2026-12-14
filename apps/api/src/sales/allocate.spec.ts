import { Prisma } from '@prisma/client';
import { allocate } from './sales.service';

const d = (v: string) => new Prisma.Decimal(v);
const s = (xs: Prisma.Decimal[]) => xs.map((x) => x.toFixed(2));

describe('allocate (chegirmani qatorlarga taqsimlash)', () => {
  it('splits proportionally and keeps the exact sum', () => {
    expect(s(allocate(d('100.00'), [d('1'), d('1'), d('1')]))).toEqual(['33.33', '33.33', '33.34']);
    expect(s(allocate(d('1000.00'), [d('144000'), d('36000')]))).toEqual(['800.00', '200.00']);
  });

  it('gives the rounding remainder to the last positive weight', () => {
    expect(s(allocate(d('0.05'), [d('1'), d('1'), d('0')]))).toEqual(['0.02', '0.03', '0.00']);
  });

  it('zero amount or zero weights → zeros', () => {
    expect(s(allocate(d('0'), [d('5'), d('5')]))).toEqual(['0.00', '0.00']);
    expect(s(allocate(d('10'), [d('0'), d('0')]))).toEqual(['0.00', '0.00']);
  });
});
