import { createIdempotencyKeeper } from './idempotency';

describe('idempotency keeper', () => {
  it('reuses the key for a retry of the same payload and renews it on change or success', () => {
    let n = 0;
    const keeper = createIdempotencyKeeper(() => `k${++n}`);
    expect(keeper.keyFor({ a: 1 })).toBe('k1');
    expect(keeper.keyFor({ a: 1 })).toBe('k1'); // qayta yuborish
    expect(keeper.keyFor({ a: 2 })).toBe('k2'); // savat o'zgardi
    keeper.reset(); // muvaffaqiyat
    expect(keeper.keyFor({ a: 2 })).toBe('k3');
  });
});
