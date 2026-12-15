import { ApiProblem, networkProblem, parseProblem } from '@multishop/shared/problem';

/**
 * Mobil API klienti: backendga to'g'ridan-to'g'ri (`{API_URL}/api/v1/...`), `Authorization: Bearer`.
 * Web'dagi BFF/cookie o'rniga tokenlar qurilmaning xavfsiz xotirasida (`TokenStore` →
 * expo-secure-store) saqlanadi.
 *
 * Refresh (ADR-019, rotatsiya): so'rov 401 qaytarsa bitta umumiy `POST /auth/refresh` yuboriladi —
 * parallel 401 lar shu bitta va'dani kutadi (single-flight). So'rov yuborilgandan keyin token
 * allaqachon yangilangan bo'lsa (boshqa so'rov yangilagan), qayta refresh qilinmaydi — aks holda
 * eski refresh token qayta ishlatilgan bo'lib, server barcha sessiyalarni bekor qiladi.
 * Asl so'rov BIR marta qayta yuboriladi. Refresh rad etilsa (400/401/403) — sessiya tugadi:
 * tokenlar o'chiriladi va `onSessionExpired` chaqiriladi. Tarmoq xatosida sessiya saqlanadi.
 */

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  /** Access token muddati, soniya. */
  expiresIn: number;
}

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

export interface TokenStore {
  load(): Promise<StoredTokens | null>;
  save(tokens: StoredTokens): Promise<void>;
  clear(): Promise<void>;
}

export type Query = Record<string, string | number | boolean | null | undefined>;

export interface RequestOptions {
  query?: Query;
  body?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
  /** Javob — ikkilik (PDF): `ArrayBuffer`. */
  binary?: boolean;
}

export interface FetchInit {
  method: string;
  headers: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}
export type FetchFn = (url: string, init: FetchInit) => Promise<Response>;

export interface ApiClientDeps {
  /** Masalan `https://api.example.uz` (`/api/v1` siz). */
  baseUrl: string;
  fetch: FetchFn;
  tokens: TokenStore;
  /** Refresh rad etildi — foydalanuvchi qayta kirishi kerak. */
  onSessionExpired: () => void;
}

export interface ApiClient {
  request<T>(method: string, path: string, opts?: RequestOptions): Promise<T>;
  get<T>(path: string, query?: Query, signal?: AbortSignal): Promise<T>;
  post<T>(path: string, body?: unknown, opts?: Omit<RequestOptions, 'body'>): Promise<T>;
  patch<T>(path: string, body?: unknown): Promise<T>;
  put<T>(path: string, body?: unknown): Promise<T>;
  /** Ikkilik javob (chek PDF). */
  binary(path: string, query?: Query): Promise<ArrayBuffer>;
  /** `POST /auth/login` — tokenlar saqlanadi. */
  login(phone: string, password: string, deviceName?: string): Promise<void>;
  /** `POST /auth/logout` (iloji bo'lsa) va tokenlarni o'chirish. */
  logout(): Promise<void>;
  /** Saqlangan sessiya bormi (ilova ochilganda). */
  hasSession(): Promise<boolean>;
}

export const API_PREFIX = '/api/v1';
export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

export function buildUrl(baseUrl: string, path: string, query?: Query): string {
  const clean = path.replace(/^\/+/, '');
  const params: string[] = [];
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v === undefined || v === null || v === '') continue;
    params.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return `${baseUrl.replace(/\/+$/, '')}${API_PREFIX}/${clean}${params.length ? `?${params.join('&')}` : ''}`;
}

type RefreshResult = { ok: true } | { ok: false; problem: ApiProblem };

const isAbort = (e: unknown): boolean =>
  !!e && typeof e === 'object' && (e as { name?: unknown }).name === 'AbortError';

export function createApiClient(deps: ApiClientDeps): ApiClient {
  /** `undefined` — hali yuklanmagan, `null` — sessiya yo'q. */
  let session: StoredTokens | null | undefined;
  let loading: Promise<StoredTokens | null> | null = null;
  let inFlight: Promise<RefreshResult> | null = null;

  async function current(): Promise<StoredTokens | null> {
    if (session !== undefined) return session;
    if (!loading) {
      loading = deps.tokens
        .load()
        .catch(() => null)
        .then((t) => {
          if (session === undefined) session = t;
          return session ?? null;
        })
        .finally(() => {
          loading = null;
        });
    }
    return loading;
  }

  async function setSession(pair: TokenPair): Promise<void> {
    session = { accessToken: pair.accessToken, refreshToken: pair.refreshToken };
    await deps.tokens.save(session);
  }

  async function expire(): Promise<void> {
    const had = session !== null;
    session = null;
    await deps.tokens.clear().catch(() => undefined);
    if (had) deps.onSessionExpired();
  }

  async function rawFetch(url: string, init: FetchInit): Promise<Response> {
    try {
      return await deps.fetch(url, init);
    } catch (e) {
      if (isAbort(e)) throw e;
      throw networkProblem(e);
    }
  }

  function send(
    method: string,
    path: string,
    opts: RequestOptions,
    accessToken: string | null,
  ): Promise<Response> {
    const headers: Record<string, string> = {
      accept: opts.binary ? 'application/pdf, application/problem+json' : 'application/json',
    };
    let body: string | undefined;
    if (opts.body !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }
    if (accessToken) headers.authorization = `Bearer ${accessToken}`;
    if (opts.idempotencyKey) headers[IDEMPOTENCY_HEADER] = opts.idempotencyKey;
    return rawFetch(buildUrl(deps.baseUrl, path, opts.query), {
      method,
      headers,
      body,
      signal: opts.signal,
    });
  }

  async function doRefresh(): Promise<RefreshResult> {
    const tokens = await current();
    if (!tokens) {
      const problem = new ApiProblem({ status: 401, code: 'UNAUTHENTICATED' });
      await expire();
      return { ok: false, problem };
    }
    let res: Response;
    try {
      res = await rawFetch(buildUrl(deps.baseUrl, 'auth/refresh'), {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      });
    } catch (e) {
      return { ok: false, problem: e instanceof ApiProblem ? e : networkProblem(e) };
    }
    if (res.ok) {
      await setSession((await res.json()) as TokenPair);
      return { ok: true };
    }
    const problem = await parseProblem(res);
    if (res.status === 400 || res.status === 401 || res.status === 403) await expire();
    return { ok: false, problem };
  }

  /** Single-flight: `usedToken` bilan yuborilgan so'rov uchun yangi access token. */
  async function refreshAfter(usedToken: string | null): Promise<RefreshResult> {
    const now = await current();
    if (now && usedToken !== null && now.accessToken !== usedToken) return { ok: true };
    if (!inFlight) {
      inFlight = doRefresh().finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  }

  async function authorized(method: string, path: string, opts: RequestOptions): Promise<Response> {
    if (inFlight) await inFlight;
    const used = (await current())?.accessToken ?? null;
    let res = await send(method, path, opts, used);
    if (res.status !== 401) return res;
    const refreshed = await refreshAfter(used);
    if (!refreshed.ok) {
      throw refreshed.problem.isNetwork ? refreshed.problem : await parseProblem(res);
    }
    res = await send(method, path, opts, (await current())?.accessToken ?? null);
    if (res.status === 401) {
      await expire();
    }
    return res;
  }

  async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
    const res = await authorized(method, path, opts);
    if (!res.ok) throw await parseProblem(res);
    if (opts.binary) return (await res.arrayBuffer()) as T;
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  return {
    request,
    get: (path, query, signal) => request('GET', path, { query, signal }),
    post: (path, body, opts) => request('POST', path, { ...opts, body }),
    patch: (path, body) => request('PATCH', path, { body }),
    put: (path, body) => request('PUT', path, { body }),
    binary: (path, query) => request<ArrayBuffer>('GET', path, { query, binary: true }),

    async login(phone, password, deviceName) {
      const res = await rawFetch(buildUrl(deps.baseUrl, 'auth/login'), {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify({ phone, password, ...(deviceName ? { deviceName } : {}) }),
      });
      if (!res.ok) throw await parseProblem(res);
      await setSession((await res.json()) as TokenPair);
    },

    async logout() {
      try {
        const tokens = await current();
        if (tokens) {
          // Refresh token tanada: refresh bo'lgan bo'lsa ham eng oxirgisi yuboriladi.
          const res = await send(
            'POST',
            'auth/logout',
            { body: { refreshToken: tokens.refreshToken } },
            tokens.accessToken,
          );
          if (res.status === 401) {
            const refreshed = await refreshAfter(tokens.accessToken);
            const next = await current();
            if (refreshed.ok && next) {
              await send(
                'POST',
                'auth/logout',
                { body: { refreshToken: next.refreshToken } },
                next.accessToken,
              );
            }
          }
        }
      } catch {
        // Tarmoq yo'q bo'lsa ham lokal sessiya o'chiriladi.
      } finally {
        session = null;
        await deps.tokens.clear().catch(() => undefined);
      }
    },

    async hasSession() {
      return (await current()) !== null;
    },
  };
}
