/** Biznes xato kodlari (docs/sprint-1.md … docs/sprint-5.md) — hammasi 409 bilan qaytadi. */
export const BUSINESS_ERRORS = {
  LOGIN_LOCKED: "5 marta noto'g'ri parol, 15 daqiqa kuting",
  PASSWORD_WRONG: "Eski parol noto'g'ri",
  CODE_INVALID: "SMS kod noto'g'ri yoki muddati o'tgan",
  NAME_TAKEN: 'Bu nom band',
  CONFIG_IN_USE: 'Konfiguratsiya ishlatilmoqda, yangisini yarating',
  ARTICLE_TAKEN: 'Bu artikul va rang band',
  PACK_CONFIG_REQUIRED: 'Qadoqli tovarga konfiguratsiya biriktiring',
  PRICE_REQUIRED: 'Majburiy narx kiritilmagan',
  // Sprint 2
  STOCK_INSUFFICIENT: 'Qoldiq yetarli emas',
  TRANSFER_FORM_INVALID: "Ombordan do'konga faqat to'liq qadoq ko'chiriladi",
  BATCH_HAS_SALES: "Partiyadan sotilgan yoki ko'chirilgan, kirimni bekor qilib bo'lmaydi",
  ALREADY_CANCELLED: 'Hujjat allaqachon bekor qilingan',
  PAYMENT_MISMATCH: "To'lov summasi hujjat summasidan oshib ketdi",
  PHONE_DUPLICATE_WARNING: 'Bu telefon raqami bilan yozuv bor, tasdiqlang',
  RATE_UNAVAILABLE: 'Valyuta kursi mavjud emas',
  // Sprint 3
  IDEMPOTENCY_KEY_REUSED: "Bu Idempotency-Key shu endpointda boshqa so'rov uchun ishlatilgan",
  CUSTOMER_REQUIRED: 'Nasiya yoki ulgurji savdo uchun mijoz tanlang',
  DISCOUNT_FORBIDDEN: "Chegirma berish huquqi yo'q",
  PACK_OPEN_REQUIRED: 'Qadoq ochish kerak: tasdiqlang (allowPackOpening: true)',
  PACK_OPEN_FORBIDDEN: "Qadoq ochish kerak, lekin huquq yo'q",
  HALF_PACK_INVALID: 'Yarim qadoq tarkibi qadoqqa mos emas',
  // Sprint 4
  OVERPAYMENT: "Yetkazib beruvchiga qarzdan ortiq to'lab bo'lmaydi",
  RETURN_EXCEEDS_SALE: "Sotilganidan ko'p qaytarib bo'lmaydi",
  PRICE_MISMATCH: 'Almashtirishda narxlar teng emas',
  NOTE_REQUIRED: 'Qarz tuzatish uchun sabab yozing',
  HAS_DEPENDENT_DOCUMENTS:
    "Hujjatga bog'liq hujjatlar bor (qaytarish, almashtirish, brak) — avval ularni bekor qiling",
  // Sprint 5
  FILE_TOO_LARGE: 'Fayl hajmi katta',
  PHONE_MISSING: "Mijozning telefoni yo'q, SMS yuborib bo'lmaydi",
  NO_DEBT: "Mijozning qarzi yo'q, qarz SMS'i yuborilmaydi",
  TEMPLATE_INVALID: "SMS shablonida noma'lum o'zgaruvchi",
  REPORT_UNKNOWN: "Bunday hisobot yo'q",
  FILE_INVALID: "Import fayli o'qilmadi",
  IMPORT_HAS_ERRORS: "Xatolar tuzatilmaguncha import qo'llanmaydi",
  IMPORT_NOT_APPLIED: "Qo'llanmagan importni bekor qilib bo'lmaydi",
  IMPORT_ALREADY_APPLIED: "Import allaqachon qo'llangan yoki bekor qilingan",
  // Sprint 6
  BARCODE_TAKEN: 'Bu shtrix-kod boshqa tovarga biriktirilgan',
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
  SMS_SEND_FAILED: { status: 502, title: 'SMS provayder xabarni qabul qilmadi' },
} as const;

export type HttpErrorCode = keyof typeof HTTP_ERRORS;

export function problemType(code: string): string {
  return `urn:multishop:problem:${code}`;
}
