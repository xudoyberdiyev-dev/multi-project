import { canonicalJson, requestHash } from './request-hash';

// Doimiy ombor (IdempotencyRecord) xatti-harakati e2e testlarda: test/idempotency.e2e-spec.ts.
describe('idempotency request hash', () => {
  it('ignores object key order and undefined fields', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { z: 1, y: 2 }], c: undefined } })).toBe(
      '{"a":{"d":[1,{"y":2,"z":1}]},"b":1}',
    );
    expect(requestHash({ body: { a: '1', b: '2' }, params: {} })).toBe(
      requestHash({ params: {}, body: { b: '2', a: '1' } }),
    );
  });

  it('differs when a value, array order or path parameter differs', () => {
    const base = requestHash({ params: { id: 'x' }, body: { lines: [1, 2], amount: '10.00' } });
    expect(requestHash({ params: { id: 'y' }, body: { lines: [1, 2], amount: '10.00' } })).not.toBe(
      base,
    );
    expect(requestHash({ params: { id: 'x' }, body: { lines: [2, 1], amount: '10.00' } })).not.toBe(
      base,
    );
    expect(requestHash({ params: { id: 'x' }, body: { lines: [1, 2], amount: '10.0' } })).not.toBe(
      base,
    );
  });

  it('is a 64-char hex SHA-256 and handles empty bodies', () => {
    expect(requestHash(undefined)).toMatch(/^[0-9a-f]{64}$/);
    expect(requestHash(null)).toBe(requestHash(undefined));
  });
});
