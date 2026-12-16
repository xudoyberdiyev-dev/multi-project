import { ApiProblem, networkProblem, parseProblem } from '@multishop/shared/problem';

/**
 * Brauzer → Next.js BFF (`/api/bff/*`) mijoz. Tokenlar httpOnly cookie'da, JS ularni ko'rmaydi.
 *
 * Access token muddati tugasa (401): bitta umumiy refresh so'rovi (`/api/auth/refresh`) yuboriladi,
 * parallel 401 lar shu bitta so'rovni kutadi; muvaffaqiyatli bo'lsa asl so'rov BIR marta qayta
 * yuboriladi; refresh muvaffaqiyatsiz yoki qayta urinish yana 401 bo'lsa — logout.
 *
 * Bir nechta tab: `ms_sv` (sessiya versiyasi, httpOnly emas) har login/refresh da o'zgaradi.
 * So'rov boshlanganda ko'rilgan versiya hozirgisidan farq qilsa, boshqa tab allaqachon yangilagan —
 * qayta refresh qilinmaydi (aks holda rotation tufayli eski refresh token rad etilardi).
 * Web Locks API bo'lsa, refresh tablar orasida ham ketma-ket bajariladi.
 */

export const CSRF_HEADER = 'x-ms-csrf';
export const SESSION_VERSION_COOKIE = 'ms_sv';

export type Query = Record<string, string | number | boolean | null | undefined>;

export interface RequestOptions {
  query?: Query;
  body?: unknown;
  /** FormData — multipart (fayl yuklash). */
  form?: FormData;
  idempotencyKey?: string;
  signal?: AbortSignal;
  /** Javobni JSON emas, Blob sifatida (PDF). */
  raw?: boolean;
}

export interface ApiClientDeps {
  fetch: typeof fetch;
  /** Hozirgi sessiya versiyasi (`ms_sv` cookie). */
  readSessionVersion: () => string | null;
  /** Refresh muvaffaqiyatsiz — sessiya tugadi. */
  onSessionExpired: () => void;
  /** Tablar orasida eksklyuziv qulf (Web Locks); bo'lmasa shunchaki bajaradi. */
  withLock?: <T>(fn: () => Promise<T>) => Promise<T>;
  basePath?: string;
}

export function buildUrl(basePath: string, path: string, query?: Query): string {
  const clean = path.replace(/^\/+/, '');
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v === undefined || v === null || v === '') continue;
    params.set(k, String(v));
  }
  const qs = params.toString();
  return `${basePath}/${clean}${qs ? `?${qs}` : ''}`;
}

export interface ApiClient {
  request<T>(method: string, path: string, opts?: RequestOptions): Promise<T>;
  get<T>(path: string, query?: Query, signal?: AbortSignal): Promise<T>;
  post<T>(path: string, body?: unknown, opts?: Omit<RequestOptions, 'body'>): Promise<T>;
  patch<T>(path: string, body?: unknown): Promise<T>;
  put<T>(path: string, body?: unknown, opts?: Omit<RequestOptions, 'body'>): Promise<T>;
  /** Faqat sessiyani yangilash (masalan, ilova ochilganda). */
  refresh(): Promise<boolean>;
}

export function createApiClient(deps: ApiClientDeps): ApiClient {
  const basePath = deps.basePath ?? '/api/bff';
  const withLock = deps.withLock ?? (<T>(fn: () => Promise<T>) => fn());
  let inFlight: Promise<boolean> | null = null;

  async function doRefresh(seenVersion: string | null): Promise<boolean> {
    return withLock(async () => {
      const current = deps.readSessionVersion();
      if (seenVersion !== null && current !== null && current !== seenVersion) {
        return true; // boshqa tab yoki so'rov allaqachon yangiladi
      }
      try {
        const res = await deps.fetch('/api/auth/refresh', {
          method: 'POST',
          headers: { [CSRF_HEADER]: '1' },
          credentials: 'same-origin',
        });
        return res.ok;
      } catch {
        return false;
      }
    });
  }

  /** Bitta umumiy refresh: parallel chaqiruvlar bir xil promise ni oladi. */
  function refreshOnce(seenVersion: string | null): Promise<boolean> {
    if (!inFlight) {
      inFlight = doRefresh(seenVersion).finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  }

  async function send(method: string, path: string, opts: RequestOptions): Promise<Response> {
    const headers: Record<string, string> = { accept: 'application/json' };
    let body: BodyInit | undefined;
    if (opts.form) {
      body = opts.form;
    } else if (opts.body !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }
    if (method !== 'GET' && method !== 'HEAD') headers[CSRF_HEADER] = '1';
    if (opts.idempotencyKey) headers['idempotency-key'] = opts.idempotencyKey;
    try {
      return await deps.fetch(buildUrl(basePath, path, opts.query), {
        method,
        headers,
        body,
        signal: opts.signal,
        credentials: 'same-origin',
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') throw e;
      throw networkProblem(e);
    }
  }

  async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
    const seenVersion = deps.readSessionVersion();
    let res = await send(method, path, opts);
    if (res.status === 401) {
      const ok = await refreshOnce(seenVersion);
      if (!ok) {
        deps.onSessionExpired();
        throw await parseProblem(res);
      }
      res = await send(method, path, opts);
      if (res.status === 401) {
        deps.onSessionExpired();
        throw await parseProblem(res);
      }
    }
    if (!res.ok) throw await parseProblem(res);
    if (opts.raw) return (await res.blob()) as T;
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  return {
    request,
    get: (path, query, signal) => request('GET', path, { query, signal }),
    post: (path, body, opts) => request('POST', path, { ...opts, body }),
    patch: (path, body) => request('PATCH', path, { body }),
    put: (path, body, opts) => request('PUT', path, { ...opts, body }),
    refresh: () => refreshOnce(deps.readSessionVersion()),
  };
}

export function isUnauthenticated(e: unknown): boolean {
  return e instanceof ApiProblem && e.status === 401;
}
