import { safeNext } from './next-path';

describe('safeNext', () => {
  it('allows internal paths only', () => {
    expect(safeNext('/sales/new')).toBe('/sales/new');
    expect(safeNext('//evil.com')).toBe('/');
    expect(safeNext('https://evil.com')).toBe('/');
    expect(safeNext('/\\evil.com')).toBe('/');
    expect(safeNext(null)).toBe('/');
  });
});
