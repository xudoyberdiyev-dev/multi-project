import { NextResponse, type NextRequest } from 'next/server';
import { apiBaseUrl, hasCsrfHeader, isTokenPair, problem, setSession } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

/** POST /api/auth/login → backend POST /auth/login; tokenlar httpOnly cookie'ga yoziladi. */
export async function POST(req: NextRequest): Promise<Response> {
  if (!hasCsrfHeader(req)) return problem(403, 'FORBIDDEN', "Ruxsat yo'q");
  let body: { phone?: unknown; password?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return problem(400, 'VALIDATION', "So'rov noto'g'ri");
  }
  let upstream: Response;
  try {
    upstream = await fetch(`${apiBaseUrl()}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ phone: body.phone, password: body.password, deviceName: 'web' }),
      cache: 'no-store',
    });
  } catch {
    return problem(502, 'NETWORK', 'Server bilan aloqa yo‘q');
  }
  const data: unknown = await upstream.json().catch(() => null);
  if (!upstream.ok || !isTokenPair(data)) {
    return new Response(JSON.stringify(data ?? {}), {
      status: upstream.ok ? 502 : upstream.status,
      headers: { 'content-type': 'application/problem+json' },
    });
  }
  const res = new NextResponse(null, { status: 204 });
  setSession(res, data);
  return res;
}
