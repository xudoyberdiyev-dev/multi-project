/**
 * Fayl havolalari (`<img src>` uchun).
 *
 * - Tovar rasmi: `GET /files/{id}` token bilan — brauzer BFF orqali (`/api/bff/files/{id}`) oladi,
 *   access token httpOnly cookie'dan qo'shiladi.
 * - Logotip: backend imzolangan `logoUrl` beradi. `PUBLIC_API_URL` sozlanmagan bo'lsa u nisbiy
 *   (`/api/v1/files/{id}/content?exp&sig`) — veb domenida bunday yo'l yo'q, shuning uchun BFF
 *   yo'liga (`/api/bff/files/{id}/content?...`) o'giriladi. To'liq (https://...) havola o'zgarmaydi.
 */

const BFF = '/api/bff';
const API_PREFIX = '/api/v1/';

export function fileUrl(fileId: string | null | undefined): string | null {
  return fileId ? `${BFF}/files/${encodeURIComponent(fileId)}` : null;
}

export function signedFileUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith(API_PREFIX)) return `${BFF}/${url.slice(API_PREFIX.length)}`;
  if (url.startsWith(`${BFF}/`)) return url;
  return null;
}
