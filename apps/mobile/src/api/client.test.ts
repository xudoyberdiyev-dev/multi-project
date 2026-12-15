import { ApiProblem } from '@multishop/shared/problem';
import { memoryStorage } from '../lib/secure-storage';
import { buildUrl, createApiClient, type FetchFn, type FetchInit } from './client';
import { ACCESS_KEY, REFRESH_KEY, createTokenStore } from './token-store';

type Reply = { status: number; body?: unknown; type?: string };

function response({ status, body, type = 'application/json' }: Reply): Response {
  const text = body === undefined ? '' : JSON.stringify(body);
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (h: string) => (h.toLowerCase() === 'content-type' ? type : null) },
    json: async () => JSON.parse(text),
    text: async () => text,
    arrayBuffer: async () => new Uint8Array([37, 80, 68, 70]).buffer,
  } as unknown as Response;
}

const BASE = 'https://api.test';

function setup(initial: Record<string, string> = { [ACCESS_KEY]: 'a1', [REFRESH_KEY]: 'r1' }) {
  const storage = memoryStorage(initial);
  const calls: { url: string; init: FetchInit }[] = [];
  let handler: (url: string, init: FetchInit) => Reply | Promise<Reply> = () => ({ status: 200 });
  const fetch: FetchFn = jest.fn(async (url: string, init: FetchInit) => {
    calls.push({ url, init });
    return response(await handler(url, init));
  });
  const onSessionExpired = jest.fn();
  const client = createApiClient({
    baseUrl: BASE,
    fetch,
    tokens: createTokenStore(storage),
    onSessionExpired,
  });
  return {
    client,
    storage,
    calls,
    onSessionExpired,
    handle: (h: typeof handler) => {
      handler = h;
    },
  };
}

const bearer = (init: FetchInit) => init.headers.authorization;

describe('buildUrl', () => {
  it('joins base, /api/v1 prefix, path and non-empty query params', () => {
    expect(buildUrl('https://x.uz/', '/sales', { from: '2026-12-01', q: '', a: undefined })).toBe(
      'https://x.uz/api/v1/sales?from=2026-12-01',
    );
    expect(buildUrl('https://x.uz', 'products', { q: "ko'k tufli" })).toBe(
      "https://x.uz/api/v1/products?q=ko'k%20tufli",
    );
  });
});

describe('mobile API client', () => {
  it('sends the bearer token from secure storage and parses JSON', async () => {
    const t = setup();
    t.handle(() => ({ status: 200, body: { id: 'u1' } }));
    await expect(t.client.get('me')).resolves.toEqual({ id: 'u1' });
    expect(t.calls[0]!.url).toBe(`${BASE}/api/v1/me`);
    expect(bearer(t.calls[0]!.init)).toBe('Bearer a1');
    expect(t.calls[0]!.init.method).toBe('GET');
  });

  it('adds the Idempotency-Key header and JSON body on mutating requests', async () => {
    const t = setup();
    t.handle(() => ({ status: 201, body: { id: 's1' } }));
    await t.client.post('sales', { saleKind: 'RETAIL' }, { idempotencyKey: 'key-1' });
    const init = t.calls[0]!.init;
    expect(init.headers['Idempotency-Key']).toBe('key-1');
    expect(init.headers['content-type']).toBe('application/json');
    expect(JSON.parse(init.body!)).toEqual({ saleKind: 'RETAIL' });
  });

  it('maps problem+json errors to ApiProblem (409 business error with details)', async () => {
    const t = setup();
    t.handle(() => ({
      status: 409,
      type: 'application/problem+json',
      body: {
        type: 'about:blank',
        title: 'Stock insufficient',
        status: 409,
        code: 'STOCK_INSUFFICIENT',
        errors: [{ productId: 'p1', size: '41', requested: 3, available: 1 }],
      },
    }));
    const error = await t.client.post('sales', {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiProblem);
    const p = error as ApiProblem;
    expect(p.code).toBe('STOCK_INSUFFICIENT');
    expect(p.isBusiness).toBe(true);
    expect(p.errors).toHaveLength(1);
  });

  it('maps a fetch failure to a NETWORK problem and keeps the session', async () => {
    const t = setup();
    t.handle(() => {
      throw new TypeError('Network request failed');
    });
    const error = (await t.client.get('dashboard').catch((e: unknown) => e)) as ApiProblem;
    expect(error.isNetwork).toBe(true);
    expect(await t.client.hasSession()).toBe(true);
  });

  it('refreshes once for parallel 401s (single-flight) and retries each request once', async () => {
    const t = setup();
    let refreshes = 0;
    t.handle(async (url, init) => {
      if (url.endsWith('/auth/refresh')) {
        refreshes += 1;
        expect(JSON.parse(init.body!)).toEqual({ refreshToken: 'r1' });
        await new Promise((r) => setTimeout(r, 5));
        return { status: 200, body: { accessToken: 'a2', refreshToken: 'r2', expiresIn: 900 } };
      }
      return bearer(init) === 'Bearer a2'
        ? { status: 200, body: { ok: url } }
        : { status: 401, type: 'application/problem+json', body: { code: 'UNAUTHENTICATED' } };
    });
    const results = await Promise.all([
      t.client.get('dashboard'),
      t.client.get('me'),
      t.client.get('notifications/unread-count'),
    ]);
    expect(results).toHaveLength(3);
    expect(refreshes).toBe(1);
    const retried = t.calls.filter((c) => bearer(c.init) === 'Bearer a2');
    expect(retried).toHaveLength(3);
    // Rotatsiya: yangi juftlik xavfsiz xotirada.
    expect(t.storage.data.get(ACCESS_KEY)).toBe('a2');
    expect(t.storage.data.get(REFRESH_KEY)).toBe('r2');
  });

  it('does not refresh again when the token was rotated after the request was sent', async () => {
    const t = setup();
    let refreshes = 0;
    let slowSent = false;
    t.handle(async (url, init) => {
      if (url.endsWith('/auth/refresh')) {
        refreshes += 1;
        return { status: 200, body: { accessToken: 'a2', refreshToken: 'r2', expiresIn: 900 } };
      }
      if (url.endsWith('/slow') && bearer(init) === 'Bearer a1') {
        slowSent = true;
        // Javob boshqa so'rov refresh qilgandan keyin keladi.
        await new Promise((r) => setTimeout(r, 20));
        return { status: 401 };
      }
      return bearer(init) === 'Bearer a2' ? { status: 200, body: {} } : { status: 401 };
    });
    const slow = t.client.get('slow');
    await new Promise((r) => setTimeout(r, 1));
    expect(slowSent).toBe(true);
    await t.client.get('fast');
    await slow;
    expect(refreshes).toBe(1);
  });

  it('expires the session when refresh is rejected', async () => {
    const t = setup();
    t.handle((url) =>
      url.endsWith('/auth/refresh')
        ? { status: 401, type: 'application/problem+json', body: { code: 'UNAUTHENTICATED' } }
        : { status: 401, type: 'application/problem+json', body: { code: 'UNAUTHENTICATED' } },
    );
    const error = (await t.client.get('me').catch((e: unknown) => e)) as ApiProblem;
    expect(error.status).toBe(401);
    expect(t.onSessionExpired).toHaveBeenCalledTimes(1);
    expect(t.storage.data.size).toBe(0);
    expect(await t.client.hasSession()).toBe(false);
  });

  it('keeps the session when refresh fails because of the network', async () => {
    const t = setup();
    t.handle((url) => {
      if (url.endsWith('/auth/refresh')) throw new TypeError('offline');
      return { status: 401 };
    });
    const error = (await t.client.get('me').catch((e: unknown) => e)) as ApiProblem;
    expect(error.isNetwork).toBe(true);
    expect(t.onSessionExpired).not.toHaveBeenCalled();
    expect(t.storage.data.get(REFRESH_KEY)).toBe('r1');
  });

  it('logs in without a bearer token and stores the token pair', async () => {
    const t = setup({});
    t.handle(() => ({
      status: 200,
      body: { accessToken: 'a9', refreshToken: 'r9', expiresIn: 900 },
    }));
    await t.client.login('+998901234567', 'secret', 'Test phone');
    expect(t.calls[0]!.url).toBe(`${BASE}/api/v1/auth/login`);
    expect(bearer(t.calls[0]!.init)).toBeUndefined();
    expect(JSON.parse(t.calls[0]!.init.body!)).toEqual({
      phone: '+998901234567',
      password: 'secret',
      deviceName: 'Test phone',
    });
    expect(t.storage.data.get(REFRESH_KEY)).toBe('r9');
  });

  it('maps a failed login to a problem without touching storage', async () => {
    const t = setup({});
    t.handle(() => ({
      status: 409,
      type: 'application/problem+json',
      body: { code: 'LOGIN_LOCKED', status: 409, title: 'Locked' },
    }));
    const error = (await t.client
      .login('+998901234567', 'x')
      .catch((e: unknown) => e)) as ApiProblem;
    expect(error.code).toBe('LOGIN_LOCKED');
    expect(t.storage.data.size).toBe(0);
  });

  it('logs out on the server with the refresh token and clears secure storage', async () => {
    const t = setup();
    t.handle(() => ({ status: 204 }));
    await t.client.logout();
    expect(t.calls[0]!.url).toBe(`${BASE}/api/v1/auth/logout`);
    expect(JSON.parse(t.calls[0]!.init.body!)).toEqual({ refreshToken: 'r1' });
    expect(t.storage.data.size).toBe(0);
    expect(t.onSessionExpired).not.toHaveBeenCalled();
  });

  it('clears local tokens on logout even when offline', async () => {
    const t = setup();
    t.handle(() => {
      throw new TypeError('offline');
    });
    await t.client.logout();
    expect(t.storage.data.size).toBe(0);
  });

  it('returns binary bodies (receipt PDF) as ArrayBuffer', async () => {
    const t = setup();
    t.handle(() => ({ status: 200, type: 'application/pdf' }));
    const buf = await t.client.binary('documents/d1/receipt', { format: '80' });
    expect(new Uint8Array(buf)[0]).toBe(37);
    expect(t.calls[0]!.url).toBe(`${BASE}/api/v1/documents/d1/receipt?format=80`);
  });
});
