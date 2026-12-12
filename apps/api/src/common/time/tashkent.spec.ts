import { dateOnly, tashkentDate, tashkentDayEnd, tashkentDayStart, tashkentYear } from './tashkent';

describe('tashkent time', () => {
  it('uses the Tashkent calendar day (UTC+5)', () => {
    expect(tashkentDate(new Date('2026-12-12T18:59:59Z'))).toBe('2026-12-12');
    expect(tashkentDate(new Date('2026-12-12T19:00:00Z'))).toBe('2026-12-13');
    expect(tashkentYear(new Date('2026-12-31T19:30:00Z'))).toBe(2027);
  });

  it('builds day boundaries and date-only values', () => {
    expect(tashkentDayStart('2026-12-12').toISOString()).toBe('2026-12-11T19:00:00.000Z');
    expect(tashkentDayEnd('2026-12-12').toISOString()).toBe('2026-12-12T19:00:00.000Z');
    expect(dateOnly('2026-12-12').toISOString()).toBe('2026-12-12T00:00:00.000Z');
  });
});
