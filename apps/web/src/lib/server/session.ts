import type { NextRequest, NextResponse } from 'next/server';

/**
 * Sessiya cookie'lari (faqat serverda o'qiladi/yoziladi):
 * - `ms_at` — access token, httpOnly, path `/api`, muddati = expiresIn (15 daqiqa).
 * - `ms_rt` — refresh token, httpOnly, path `/api/auth` (faqat refresh/logout ko'radi), 30 kun.
 * - `ms_sv` — sessiya versiyasi (sir emas, JS o'qiydi): kirilganini bilish va tablar orasida
 *   refresh ni muvofiqlashtirish uchun; har login/refresh da yangilanadi.
 */
export const ACCESS_COOKIE = 'ms_at';
export const REFRESH_COOKIE = 'ms_rt';
export const VERSION_COOKIE = 'ms_sv';
export const CSRF_HEADER = 'x-ms-csrf';

const REFRESH_MAX_AGE = 30 * 24 * 60 * 60;

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

/** Backend manzili: NEXT_PUBLIC_API_URL (yoki API_URL), oxiriga /api/v1 qo'shiladi. */
export function apiBaseUrl(): string {
  const raw = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
  return `${raw.replace(/\/+$/, '').replace(/\/api\/v1$/, '')}/api/v1`;
}

const secure = () => process.env.NODE_ENV === 'production';

export function setSession(res: NextResponse, tokens: TokenPair): void {
  const accessAge = Math.max(30, Math.floor(tokens.expiresIn) - 30);
  res.cookies.set(ACCESS_COOKIE, tokens.accessToken, {
    httpOnly: true,
    secure: secure(),
    sameSite: 'lax',
    path: '/api',
    maxAge: accessAge,
  });
  res.cookies.set(REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    secure: secure(),
    sameSite: 'strict',
    path: '/api/auth',
    maxAge: REFRESH_MAX_AGE,
  });
  res.cookies.set(
    VERSION_COOKIE,
    `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    {
      httpOnly: false,
      secure: secure(),
      sameSite: 'lax',
      path: '/',
      maxAge: REFRESH_MAX_AGE,
    },
  );
}

export function clearSession(res: NextResponse): void {
  res.cookies.set(ACCESS_COOKIE, '', { path: '/api', maxAge: 0 });
  res.cookies.set(REFRESH_COOKIE, '', { path: '/api/auth', maxAge: 0 });
  res.cookies.set(VERSION_COOKIE, '', { path: '/', maxAge: 0 });
}

/** CSRF himoyasi: o'zgartiruvchi so'rovlarda maxsus sarlavha (boshqa saytdan preflight'siz yuborib bo'lmaydi). */
export function hasCsrfHeader(req: NextRequest): boolean {
  return req.headers.get(CSRF_HEADER) === '1';
}

export function isTokenPair(v: unknown): v is TokenPair {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.accessToken === 'string' &&
    typeof o.refreshToken === 'string' &&
    typeof o.expiresIn === 'number'
  );
}

export function problem(status: number, code: string, title: string): Response {
  return new Response(
    JSON.stringify({ type: `urn:multishop:problem:${code}`, title, status, code }),
    {
      status,
      headers: { 'content-type': 'application/problem+json' },
    },
  );
}
