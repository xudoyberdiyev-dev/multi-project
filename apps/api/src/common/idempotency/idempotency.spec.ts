import { AuthUser } from '../auth/auth-user';
import { IdempotencyService } from './idempotency.service';
import { IDEMPOTENCY_TTL_MS, InMemoryIdempotencyStore } from './idempotency.store';

const user = (userId = 'u1', companyId = 'c1'): AuthUser => ({
  userId,
  companyId,
  permissions: new Set(),
});

describe('idempotency', () => {
  it('store expires entries after the TTL (24h)', async () => {
    let now = 1_000;
    const store = new InMemoryIdempotencyStore(() => now);
    await store.put('k', 'doc-1');
    now += IDEMPOTENCY_TTL_MS - 1;
    expect(await store.get('k')).toBe('doc-1');
    now += 1;
    expect(await store.get('k')).toBeNull();
  });

  it('same key + same user → create runs once; other user or key → runs again', async () => {
    const service = new IdempotencyService(new InMemoryIdempotencyStore());
    let n = 0;
    const create = () => Promise.resolve(`doc-${++n}`);
    expect(await service.run(user(), 'a', create)).toBe('doc-1');
    expect(await service.run(user(), 'a', create)).toBe('doc-1');
    expect(await service.run(user('u2'), 'a', create)).toBe('doc-2');
    expect(await service.run(user('u1', 'c2'), 'a', create)).toBe('doc-3');
    expect(await service.run(user(), 'b', create)).toBe('doc-4');
  });

  it('concurrent requests with the same key share one creation', async () => {
    const service = new IdempotencyService(new InMemoryIdempotencyStore());
    let n = 0;
    const create = () => new Promise<string>((r) => setTimeout(() => r(`doc-${++n}`), 20));
    const results = await Promise.all([
      service.run(user(), 'x', create),
      service.run(user(), 'x', create),
    ]);
    expect(results).toEqual(['doc-1', 'doc-1']);
    expect(n).toBe(1);
  });

  it('a failed creation does not burn the key', async () => {
    const service = new IdempotencyService(new InMemoryIdempotencyStore());
    await expect(service.run(user(), 'f', () => Promise.reject(new Error('boom')))).rejects.toThrow(
      'boom',
    );
    expect(await service.run(user(), 'f', () => Promise.resolve('doc-ok'))).toBe('doc-ok');
  });
});
