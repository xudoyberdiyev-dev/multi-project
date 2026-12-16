/**
 * BFF proksi yo'lini tekshiradi. Login/refresh/logout bu yerdan o'tmaydi (tokenlar brauzerga
 * chiqmasligi uchun), faqat ochiq parolni tiklash yo'llari ruxsat etiladi.
 */
export function upstreamPath(segments: string[]): string | null {
  if (!segments.length) return null;
  for (const s of segments) {
    if (!s || s === '.' || s === '..' || s.includes('/') || s.includes('\\')) return null;
  }
  if (segments[0] === 'auth' && segments[1] !== 'password-reset') return null;
  return segments.map((s) => encodeURIComponent(s)).join('/');
}
