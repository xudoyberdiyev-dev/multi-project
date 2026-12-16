import { upstreamPath } from './proxy-path';

describe('BFF upstream path', () => {
  it('passes normal API paths', () => {
    expect(upstreamPath(['stock', 'products', 'abc'])).toBe('stock/products/abc');
    expect(upstreamPath(['auth', 'password-reset', 'request'])).toBe('auth/password-reset/request');
  });
  it('blocks token endpoints and traversal', () => {
    expect(upstreamPath(['auth', 'login'])).toBeNull();
    expect(upstreamPath(['auth', 'refresh'])).toBeNull();
    expect(upstreamPath(['..', 'admin'])).toBeNull();
    expect(upstreamPath([])).toBeNull();
  });
});
