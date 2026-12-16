import { formatDate, formatDateTime, todayTashkent } from './format';

describe('dates in Asia/Tashkent', () => {
  it('formats UTC timestamps in Tashkent time', () => {
    expect(formatDateTime('2026-12-14T20:30:00.000Z')).toBe('15.12.2026 01:30');
    expect(formatDate('2026-12-14T20:30:00.000Z')).toBe('15.12.2026');
    expect(formatDate('2026-12-14')).toBe('14.12.2026');
  });
  it('computes the business day', () => {
    expect(todayTashkent(new Date('2026-12-14T19:30:00Z'))).toBe('2026-12-15');
  });
});
