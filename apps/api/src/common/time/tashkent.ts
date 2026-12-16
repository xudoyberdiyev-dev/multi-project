/**
 * Biznes sanasi Asia/Tashkent vaqt zonasida (UTC+5, yozgi vaqt yo'q).
 * Server UTC'da ishlaydi, lekin "bugun", kurs sanasi va hujjat yili Toshkent kuni bo'yicha.
 */
export const BUSINESS_TZ = 'Asia/Tashkent';

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Vaqt nuqtasining Toshkent kalendar sanasi: `YYYY-MM-DD`. */
export function tashkentDate(at: Date = new Date()): string {
  return dateFormat.format(at);
}

/** Toshkent bo'yicha yil (hujjat raqami uchun). */
export function tashkentYear(at: Date = new Date()): number {
  return Number(tashkentDate(at).slice(0, 4));
}

/** `YYYY-MM-DD` → `@db.Date` ustuni uchun UTC yarim tun. */
export function dateOnly(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

/** `@db.Date` qiymati → `YYYY-MM-DD`. */
export function formatDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/** Toshkent kunining boshi (UTC vaqt nuqtasi): `2026-12-12` → 2026-12-11T19:00:00Z. */
export function tashkentDayStart(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000+05:00`);
}

/** Toshkent kunining oxiri (keyingi kun boshi, istisno chegara). */
export function tashkentDayEnd(isoDate: string): Date {
  return new Date(tashkentDayStart(isoDate).getTime() + 86_400_000);
}
