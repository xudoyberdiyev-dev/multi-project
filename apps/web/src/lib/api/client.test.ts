import { createApiClient, buildUrl } from './client';
import { ApiProblem } from '@multishop/shared/problem';

function json(status: number, body: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });
}
const unauth = () =>
  json(401, { status: 401, code: 'UNAUTHENTICATED', title: 'Kirish talab qilinadi' });

function setup(handler: (url: string, init: RequestInit) => Promise<Response> | Response) {
  let version = 'v1';
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init ?? {}),
  );
  const onSessionExpired = vi.fn();
  const client = createApiClient({
    fetch: fetchMock as unknown as typeof fetch,
    readSessionVersion: () => version,
    onSessionExpired,
  });
  return {
    client,
    fetchMock,
    onSessionExpired,
    setVersion: (v: string) => {
      version = v;
    },
  };
}

describe('api client', () => {
  it('builds urls with query, skipping empty values', () => {
    expect(
      buildUrl('/api/bff', '/stock', { q: 'nike', cursor: undefined, lowOnly: true, x: '' }),
    ).toBe('/api/bff/stock?q=nike&lowOnly=true');
  });

  it('returns JSON and sends CSRF + idempotency headers on POST', async () => {
    const { client, fetchMock } = setup(() => json(201, { id: 'd1' }));
    const doc = await client.post<{ id: string }>('purchases', { a: 1 }, { idempotencyKey: 'k1' });
    expect(doc).toEqual({ id: 'd1' });
    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers['x-ms-csrf']).toBe('1');
    expect(headers['idempotency-key']).toBe('k1');
    expect(init.body).toBe('{"a":1}');
  });

  it('refreshes once and retries the request after 401', async () => {
    let refreshed = false;
    const { client, fetchMock, onSessionExpired } = setup((url) => {
      if (url === '/api/auth/refresh') {
        refreshed = true;
        return new Response(null, { status: 204 });
      }
      return refreshed ? json(200, { ok: true }) : unauth();
    });
    await expect(client.get('me')).resolves.toEqual({ ok: true });
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual([
      '/api/bff/me',
      '/api/auth/refresh',
      '/api/bff/me',
    ]);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('shares a single in-flight refresh between parallel requests', async () => {
    let refreshCalls = 0;
    let refreshed = false;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { client } = setup(async (url) => {
      if (url === '/api/auth/refresh') {
        refreshCalls++;
        await gate;
        refreshed = true;
        return new Response(null, { status: 204 });
      }
      return refreshed ? json(200, { url }) : unauth();
    });
    const all = Promise.all([client.get('a'), client.get('b'), client.get('c')]);
    await new Promise((r) => setTimeout(r, 0));
    release();
    const results = await all;
    expect(refreshCalls).toBe(1);
    expect(results).toHaveLength(3);
  });

  it('logs out when refresh fails', async () => {
    const { client, onSessionExpired } = setup((url) =>
      url === '/api/auth/refresh' ? unauth() : unauth(),
    );
    await expect(client.get('me')).rejects.toBeInstanceOf(ApiProblem);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('retries only once: a second 401 after refresh logs out', async () => {
    const { client, fetchMock, onSessionExpired } = setup((url) =>
      url === '/api/auth/refresh' ? new Response(null, { status: 204 }) : unauth(),
    );
    await expect(client.get('me')).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('skips refresh when another tab already rotated the session', async () => {
    let calls = 0;
    const ctx = setup((url) => {
      if (url === '/api/auth/refresh') throw new Error('must not refresh');
      calls++;
      if (calls === 1) {
        ctx.setVersion('v2'); // boshqa tab shu orada yangiladi
        return unauth();
      }
      return json(200, { ok: 1 });
    });
    await expect(ctx.client.get('me')).resolves.toEqual({ ok: 1 });
    expect(ctx.onSessionExpired).not.toHaveBeenCalled();
  });

  it('does not refresh on business errors and maps network failures', async () => {
    const { client, fetchMock } = setup(() =>
      json(409, { status: 409, code: 'NAME_TAKEN', title: 'Bu nom band' }),
    );
    await expect(client.post('brands', { name: 'x' })).rejects.toMatchObject({
      code: 'NAME_TAKEN',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const net = setup(() => {
      throw new TypeError('Failed to fetch');
    });
    await expect(net.client.get('me')).rejects.toMatchObject({ code: 'NETWORK', status: 0 });
  });
});
