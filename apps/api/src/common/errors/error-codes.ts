/** Sprint 1 biznes xato kodlari (docs/sprint-1.md) — hammasi 409 bilan qaytadi. */
export const BUSINESS_ERRORS = {
  LOGIN_LOCKED: "5 marta noto'g'ri parol, 15 daqiqa kuting",
  PASSWORD_WRONG: "Eski parol noto'g'ri",
  CODE_INVALID: "SMS kod noto'g'ri yoki muddati o'tgan",
  NAME_TAKEN: 'Bu nom band',
  CONFIG_IN_USE: 'Konfiguratsiya ishlatilmoqda, yangisini yarating',
  ARTICLE_TAKEN: 'Bu artikul va rang band',
  PACK_CONFIG_REQUIRED: 'Qadoqli tovarga konfiguratsiya biriktiring',
  PRICE_REQUIRED: 'Majburiy narx kiritilmagan',
} as const;

export type BusinessErrorCode = keyof typeof BUSINESS_ERRORS;

/** Umumiy HTTP xatolari. */
export const HTTP_ERRORS = {
  VALIDATION: { status: 400, title: "So'rov noto'g'ri" },
  UNAUTHENTICATED: { status: 401, title: 'Kirish talab qilinadi' },
  FORBIDDEN: { status: 403, title: "Ruxsat yo'q" },
  NOT_FOUND: { status: 404, title: 'Topilmadi' },
  METHOD_NOT_ALLOWED: { status: 405, title: 'Metod ruxsat etilmagan' },
  PAYLOAD_TOO_LARGE: { status: 413, title: "So'rov juda katta" },
  UNSUPPORTED_MEDIA_TYPE: { status: 415, title: "Kontent turi qo'llab-quvvatlanmaydi" },
  INTERNAL: { status: 500, title: 'Ichki xato' },
} as const;

export type HttpErrorCode = keyof typeof HTTP_ERRORS;

export function problemType(code: string): string {
  return `urn:multishop:problem:${code}`;
}
