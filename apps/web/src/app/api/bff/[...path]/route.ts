import type { NextRequest } from 'next/server';
import { upstreamPath } from '@/lib/server/proxy-path';
import { ACCESS_COOKIE, apiBaseUrl, hasCsrfHeader, problem } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

const FORWARD_REQUEST_HEADERS = ['content-type', 'accept', 'idempotency-key', 'accept-language'];
const FORWARD_RESPONSE_HEADERS = [
  'content-type',
  'content-disposition',
  'cache-control',
  'x-content-type-options',
];

type Ctx = { params: Promise<{ path: string[] }> };

/**
 * BFF proksi: brauzer → /api/bff/<yo'l> → backend /api/v1/<yo'l>.
 * Access token httpOnly cookie'dan olinib `Authorization: Bearer` sifatida qo'shiladi.
 * Fayllar ham shu yo'ldan: `GET /files/{id}` (token bilan) va ommaviy imzolangan
 * `GET /files/{id}/content?exp&sig` (`logoUrl`, `lib/api/files.ts`) — so'rov satri o'zgarmaydi.
 */
async function handle(req: NextRequest, ctx: Ctx): Promise<Response> {
  const { path } = await ctx.params;
  const target = upstreamPath(path);
  if (!target) return problem(404, 'NOT_FOUND', 'Topilmadi');
  const method = req.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && !hasCsrfHeader(req)) {
    return problem(403, 'FORBIDDEN', "Ruxsat yo'q");
  }

  const headers = new Headers();
  for (const h of FORWARD_REQUEST_HEADERS) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }
  const access = req.cookies.get(ACCESS_COOKIE)?.value;
  if (access) headers.set('authorization', `Bearer ${access}`);

  const body = method === 'GET' || method === 'HEAD' ? undefined : await req.arrayBuffer();
  let upstream: Response;
  try {
    upstream = await fetch(`${apiBaseUrl()}/${target}${req.nextUrl.search}`, {
      method,
      headers,
      body: body && body.byteLength ? body : undefined,
      cache: 'no-store',
      redirect: 'manual',
    });
  } catch {
    return problem(502, 'NETWORK', 'Server bilan aloqa yo‘q');
  }

  const out = new Headers({ 'cache-control': 'no-store' });
  for (const h of FORWARD_RESPONSE_HEADERS) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  return new Response(upstream.status === 204 ? null : upstream.body, {
    status: upstream.status,
    headers: out,
  });
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
