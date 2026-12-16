import { NextResponse, type NextRequest } from 'next/server';
import {
  REFRESH_COOKIE,
  apiBaseUrl,
  clearSession,
  hasCsrfHeader,
  isTokenPair,
  problem,
  setSession,
} from '@/lib/server/session';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/refresh → backend POST /auth/refresh (rotation). Muvaffaqiyatsiz bo'lsa cookie'lar
 * tozalanadi va 401 qaytadi — mijoz logout qiladi.
 */
export async function POST(req: NextRequest): Promise<Response> {
  if (!hasCsrfHeader(req)) return problem(403, 'FORBIDDEN', "Ruxsat yo'q");
  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) {
    const res = NextResponse.json(
      { status: 401, code: 'UNAUTHENTICATED', title: 'Kirish talab qilinadi' },
      { status: 401 },
    );
    clearSession(res);
    return res;
  }
  let upstream: Response;
  try {
    upstream = await fetch(`${apiBaseUrl()}/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
    });
  } catch {
    // Tarmoq xatosi — sessiyani o'chirmaymiz, keyinroq qayta urinish mumkin.
    return problem(502, 'NETWORK', 'Server bilan aloqa yo‘q');
  }
  const data: unknown = await upstream.json().catch(() => null);
  if (upstream.ok && isTokenPair(data)) {
    const res = new NextResponse(null, { status: 204 });
    setSession(res, data);
    return res;
  }
  if (upstream.status >= 500) return problem(502, 'INTERNAL', 'Ichki xato');
  const res = NextResponse.json(
    { status: 401, code: 'UNAUTHENTICATED', title: 'Kirish talab qilinadi' },
    { status: 401 },
  );
  clearSession(res);
  return res;
}
