import type { Me } from '@multishop/shared/api-types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';
import { createApiClient, type FetchFn, type FetchInit } from '../api/client';
import { createEndpoints } from '../api/endpoints';
import { ACCESS_KEY, REFRESH_KEY, createTokenStore } from '../api/token-store';
import { SessionProvider } from '../auth/session';
import { I18nProvider } from '../i18n';
import { memoryStorage } from '../lib/secure-storage';
import type { Biometrics } from '../lock/biometrics';
import { LockProvider } from '../lock/lock-context';
import { createPinStore } from '../lock/pin';
import type { PushNative } from '../push/native';
import { createPushService, unsupportedPushNative } from '../push/push';
import type { Services } from '../services';
import { ServicesProvider } from '../services';

export type Reply = { status: number; body?: unknown };
export type Route = (url: string, init: FetchInit) => Reply | Promise<Reply>;

export function fakeResponse({ status, body }: Reply): Response {
  const text = body === undefined ? '' : JSON.stringify(body);
  const type = status >= 400 ? 'application/problem+json' : 'application/json';
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (h: string) => (h.toLowerCase() === 'content-type' ? type : null) },
    json: async () => JSON.parse(text),
    text: async () => text,
    arrayBuffer: async () => new ArrayBuffer(0),
  } as unknown as Response;
}

export const ME: Me = {
  id: 'u1',
  phone: '+998901234567',
  fullName: 'Aziz Sotuvchi',
  locale: 'UZ_LATN',
  companyId: 'c1',
  permissions: [
    'dashboard.view',
    'notification.view',
    'sale.view',
    'sale.create',
    'customer.view',
    'payment.receive',
    'report.view',
  ],
};

/** Testlar uchun PBKDF2 iteratsiyalari kam (tezlik uchun); haqiqiy ilovada 10 000. */
export const TEST_PIN_ITERATIONS = 10;

export interface TestServicesOptions {
  /** `"GET me"` ko'rinishidagi kalitlar (prefiks va query'siz). */
  routes?: Record<string, Route | Reply>;
  signedIn?: boolean;
  pin?: string;
  biometrics?: Partial<Biometrics>;
  /** Soxta push qatlami (standart — qo'llab-quvvatlanmaydigan qurilma). */
  pushNative?: PushNative;
}

/** Soxta Services: xotiradagi storage + marshrut jadvali bo'yicha javob beradigan fetch. */
export async function createTestServices(opts: TestServicesOptions = {}) {
  const storage = memoryStorage(
    opts.signedIn ? { [ACCESS_KEY]: 'access-1', [REFRESH_KEY]: 'refresh-1' } : {},
  );
  const calls: { method: string; path: string; url: string; init: FetchInit }[] = [];
  const routes: Record<string, Route | Reply> = {
    'GET me': { status: 200, body: ME },
    ...opts.routes,
  };
  const fetch: FetchFn = jest.fn(async (url: string, init: FetchInit) => {
    const path = url.replace(/^https?:\/\/[^/]+\/api\/v1\//, '').split('?')[0]!;
    const method = init.method ?? 'GET';
    calls.push({ method, path, url, init });
    const route = routes[`${method} ${path}`];
    if (!route) {
      return fakeResponse({
        status: 404,
        body: { type: 'about:blank', title: 'Not Found', status: 404, code: 'NOT_FOUND' },
      });
    }
    return fakeResponse(typeof route === 'function' ? await route(url, init) : route);
  });
  const listeners = new Set<() => void>();
  const api = createApiClient({
    baseUrl: 'https://api.test',
    fetch,
    tokens: createTokenStore(storage),
    onSessionExpired: () => listeners.forEach((l) => l()),
  });
  const pins = createPinStore(storage, TEST_PIN_ITERATIONS);
  if (opts.pin) await pins.setPin(opts.pin);
  const biometrics: Biometrics = {
    available: async () => false,
    authenticate: async () => false,
    ...opts.biometrics,
  };
  const endpoints = createEndpoints(api);
  const push = createPushService({
    storage,
    endpoints,
    native: opts.pushNative ?? unsupportedPushNative,
    warn: () => undefined,
  });
  const services: Services = {
    api,
    endpoints,
    pins,
    biometrics,
    push,
    apiUrl: 'https://api.test',
    deviceName: 'Multishop test',
    onSessionExpired(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return { services, storage, calls, fetch };
}

export function testQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
}

/** Ekranni haqiqiy provayderlar (sessiya, qulf, i18n, query) bilan chizadi. */
export function renderWithProviders(ui: ReactElement, services: Services) {
  const queryClient = testQueryClient();
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ServicesProvider services={services}>
        <I18nProvider>
          <SessionProvider>
            <LockProvider>{children}</LockProvider>
          </SessionProvider>
        </I18nProvider>
      </ServicesProvider>
    </QueryClientProvider>
  );
  return render(ui, { wrapper: Wrapper });
}

/** Ekran komponentiga beriladigan soxta navigatsiya. */
export function fakeNavigation() {
  return {
    navigate: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
    setOptions: jest.fn(),
    getParent: jest.fn(() => ({ navigate: jest.fn() })),
  };
}
