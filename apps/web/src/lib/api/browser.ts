'use client';

import { createApiClient, SESSION_VERSION_COOKIE, type ApiClient } from './client';

export const SESSION_EXPIRED_EVENT = 'ms:session-expired';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks) return fn();
  return locks.request('multishop-refresh', fn) as Promise<T>;
}

let client: ApiClient | null = null;

/** Brauzerdagi yagona API mijoz. */
export function api(): ApiClient {
  if (!client) {
    client = createApiClient({
      fetch: (...args) => fetch(...args),
      readSessionVersion: () => readCookie(SESSION_VERSION_COOKIE),
      onSessionExpired: () => window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT)),
      withLock,
    });
  }
  return client;
}

export function hasSessionCookie(): boolean {
  return readCookie(SESSION_VERSION_COOKIE) !== null;
}
