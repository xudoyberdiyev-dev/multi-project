import { NextResponse, type NextRequest } from 'next/server';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  apiBaseUrl,
  clearSession,
  hasCsrfHeader,
  problem,
} from '@/lib/server/session';

export const dynamic = 'force-dynamic';

/** POST /api/auth/logout: backend'da refresh token bekor qilinadi (iloji bo'lsa), cookie'lar o'chadi. */
export async function POST(req: NextRequest): Promise<Response> {
  if (!hasCsrfHeader(req)) return problem(403, 'FORBIDDEN', "Ruxsat yo'q");
  const access = req.cookies.get(ACCESS_COOKIE)?.value;
  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
  if (access && refreshToken) {
    try {
      await fetch(`${apiBaseUrl()}/auth/logout`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${access}` },
        body: JSON.stringify({ refreshToken }),
        cache: 'no-store',
      });
    } catch {
      // backend javob bermasa ham lokal sessiya tugaydi
    }
  }
  const res = new NextResponse(null, { status: 204 });
  clearSession(res);
  return res;
}
