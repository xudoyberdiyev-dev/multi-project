/**
 * Ilova sozlamalari. `EXPO_PUBLIC_*` o'zgaruvchilari build vaqtida bundle ichiga joylanadi — bu yerda
 * maxfiy qiymat bo'lmaydi (faqat API manzili).
 */
const DEFAULT_API_URL = 'http://localhost:3000';

/** Oxiridagi `/` va tasodifan qo'shilgan `/api/v1` olib tashlanadi: klient o'zi qo'shadi. */
export function normalizeApiUrl(value: string | undefined | null): string {
  const raw = (value ?? '').trim() || DEFAULT_API_URL;
  return raw.replace(/\/+$/, '').replace(/\/api\/v1$/, '');
}

/** Production'da faqat HTTPS (lokal manzillardan tashqari). */
export function isInsecureApiUrl(url: string): boolean {
  if (url.startsWith('https://')) return false;
  return !/^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d+\.\d+)(:\d+)?$/.test(url);
}

export const API_URL = normalizeApiUrl(process.env.EXPO_PUBLIC_API_URL);

/** Fonga o'tgandan keyin shuncha vaqt o'tsa PIN so'raladi (FR-TIZ-03). */
export const LOCK_TIMEOUT_MS = 60_000;
