# apps/web — Multi shop veb paneli

Egasi uchun veb panel: savdo, ombor, mijozlar, yetkazib beruvchilar, katalog, hisobotlar, import va
audit. **Next.js 15 (App Router)** (ADR-002), TypeScript (strict), Tailwind CSS v4, TanStack Query,
react-hook-form + zod, decimal.js. Batafsil tavsif: [`docs/web-panel.md`](../../docs/web-panel.md).

## Ishga tushirish

Talab: Node 22 (`.nvmrc`), ishlab turgan backend (`apps/api`, odatda `http://localhost:3000`).

```bash
# repo ildizida
npm ci
cp apps/web/.env.example apps/web/.env.local   # kerak bo'lsa manzilni o'zgartiring
npm run dev:web                                # http://localhost:3001
```

Backend boshqa portda bo'lsa, `apps/web/.env.local` dagi `NEXT_PUBLIC_API_URL` ni o'zgartiring.

## Muhit o'zgaruvchilari

| O'zgaruvchi | Majburiy | Tavsif |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | ha | Backend manzili, `/api/v1` siz (masalan `http://localhost:3000`). Faqat serverda (route handler) o'qiladi: brauzer backendga to'g'ridan-to'g'ri bormaydi. |
| `API_URL` | yo'q | Server ichki tarmog'ida boshqa manzil kerak bo'lsa (`NEXT_PUBLIC_API_URL` dan ustun). |

Repoda hech qanday maxfiy qiymat yo'q. `.env*.local` fayllari git'ga kirmaydi.

## Buyruqlar

| Ildizdan | `apps/web` ichida | Nima qiladi |
| --- | --- | --- |
| `npm run dev:web` | `npm run dev` | Dev server, port 3001 |
| `npm run build:web` | `npm run build` | Production build (`output: 'standalone'`) |
| `npm run lint:web` | `npm run lint` | ESLint + Prettier tekshiruvi |
| `npm run typecheck:web` | `npm run typecheck` | `tsc --noEmit` |
| `npm run test:web` | `npm run test` | Vitest + Testing Library |
| — | `npm run format` | Prettier bilan formatlash |
| — | `npm run i18n:cyrl` | `uz-Latn.json` dan `uz-Cyrl.json` ni qayta yaratish |
| — | `npm run smoke` | Lokal API + `next start` ga qarshi BFF smoke (`docs/web-panel.md` §10) |

`uz-Latn.json` o'zgarsa, `npm run i18n:cyrl` ni ishga tushirib, yaratilgan `uz-Cyrl.json` ni ham
commit qiling — test ikki fayl mosligini tekshiradi.

## Tuzilma

```
src/
  app/
    (auth)/            kirish (S-01), parolni tiklash (S-02)
    (app)/             menyuli sahifalar (S-10 … S-91)
    api/auth/*         login, refresh, logout — httpOnly cookie
    api/bff/[...path]  backendga proksi (access token cookie'dan qo'shiladi)
  components/          UI bloklari, jadval/sahifalash, tanlagichlar, hujjat ko'rinishi
  lib/
    api/endpoints.ts   BARCHA endpointlar
    api/client.ts      fetch mijozi: 401 → bitta refresh → bir marta qayta urinish
    nav.ts             menyu va ruxsat bo'yicha filtr
    i18n/              tarjima (cookie, provayder)
  (umumiy, packages/shared → @multishop/shared/*)
    api-types          BARCHA API turlari (taxminiylari `@assumed` bilan belgilangan)
    problem            RFC 9457 xatolari → o'zbekcha xabar
    money, format      decimal.js: summa hisobi va formatlash
    sale/cart          savat → /sales/preview so'rovi, to'lov taqsimoti tekshiruvi
    i18n/translit      lotin → kirill transliteratsiya
  messages/            uz-Latn.json (asosiy), uz-Cyrl.json (yaratilgan)
  middleware.ts        sessiyasiz foydalanuvchini /login ga yo'naltiradi
```
