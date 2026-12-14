import { InMemoryResetCodeStore, RESET_CODE_TTL_MS } from './reset-code.store';

describe('InMemoryResetCodeStore', () => {
  const phone = '+998901112233';
  let now: number;
  let store: InMemoryResetCodeStore;

  beforeEach(() => {
    now = 1_000_000;
    store = new InMemoryResetCodeStore(() => now);
  });

  it('accepts the right code once', async () => {
    await store.save(phone, '123456');
    expect(await store.verify(phone, '123456')).toBe('ok');
    expect(await store.verify(phone, '123456')).toBe('invalid');
  });

  it('expires after 5 minutes (FR-TIZ-02)', async () => {
    await store.save(phone, '123456');
    now += RESET_CODE_TTL_MS;
    expect(await store.verify(phone, '123456')).toBe('invalid');
  });

  it('burns the code after 5 wrong attempts', async () => {
    await store.save(phone, '123456');
    for (let i = 0; i < 5; i++) expect(await store.verify(phone, '000000')).toBe('invalid');
    expect(await store.verify(phone, '123456')).toBe('invalid');
  });

  it('exposes the code only in test env', async () => {
    await store.save(phone, '654321');
    expect(store.peekForTesting(phone)).toBe('654321');
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      expect(() => store.peekForTesting(phone)).toThrow();
    } finally {
      process.env.NODE_ENV = prev;
    }
  });
});
