# @multishop/shared

Web (`apps/web`) va mobil (`apps/mobile`) ilovalar uchun umumiy, freymvorksiz TypeScript kod
(ADR-007). Build bosqichi yo'q: paket TS manbasi sifatida ulanadi — Next.js uni
`transpilePackages` orqali, Metro/Jest (Expo) esa Babel bilan o'zi kompilyatsiya qiladi.

| Import | Mazmuni |
| --- | --- |
| `@multishop/shared/api-types` | API turlari (backend DTO'lari bilan solishtirilgan, docs/web-panel.md §7) |
| `@multishop/shared/money` | Pul: decimal.js, ROUND_HALF_UP, satr ↔ Decimal, formatlash |
| `@multishop/shared/format` | Sana/vaqt (`Asia/Tashkent`) |
| `@multishop/shared/problem` | RFC 9457 problem+json → `ApiProblem`, foydalanuvchi xabari |
| `@multishop/shared/idempotency` | `Idempotency-Key` yaratish va qayta yuborishda saqlash |
| `@multishop/shared/sale/cart` | Savat modeli, `POST /sales` so'rovini qurish, to'lov taqsimoti |
| `@multishop/shared/reports` | Hisobot filtrlari → so'rov |
| `@multishop/shared/notifications` | Yig'ma eslatma matni |
| `@multishop/shared/i18n/translit` | O'zbek lotin → kirill transliteratsiyasi |
| `@multishop/shared/i18n/translate` | Xabarlar lug'ati: `flatten`, `translate` |

Qoidalar: React, Next.js, React Native yoki brauzer/Node API'lariga bog'liq kod bu yerga
kirmaydi (faqat standart `fetch` `Response` turi va `Intl`).

```bash
npm run test:shared       # Vitest
npm run typecheck:shared  # tsc --noEmit
npm run lint:shared       # ESLint + Prettier
```
