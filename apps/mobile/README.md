# apps/mobile — Multishop mobil ilova

**React Native (Expo SDK 58) + TypeScript strict + TanStack Query.** Egasi 2026-12-15 da Flutter
o'rniga React Native'ni tanladi (ADR-020; ADR-001 va ADR-008 o'zgartirildi). Arxitektura, xavfsizlik
va ekran ↔ API xaritasi: [docs/mobile.md](../../docs/mobile.md).

Ilova API'ga to'g'ridan-to'g'ri ulanadi (`Authorization: Bearer`), web paneldagi BFF/cookie
ishlatilmaydi. Tokenlar va PIN xeshi faqat `expo-secure-store` da (AsyncStorage ishlatilmaydi).

## Ishga tushirish

Talablar: Node.js 22, ishlab turgan API (`npm run start:dev -w apps/api`), telefonda
[Expo Go](https://expo.dev/go) yoki dev build.

```bash
npm install                          # repo ildizida (npm workspaces)
cp apps/mobile/.env.example apps/mobile/.env
# .env: EXPO_PUBLIC_API_URL=http://<kompyuter IP manzili>:3000
npm run dev:mobile                   # Expo dev server; QR kodni Expo Go bilan skanerlang
```

- Telefon va kompyuter bitta tarmoqda bo'lishi kerak; `localhost` telefonda ishlamaydi —
  kompyuterning lokal IP manzilini yozing. Android emulyatorda: `http://10.0.2.2:3000`.
- `EXPO_PUBLIC_API_URL` oxiridagi `/api/v1` va `/` avtomatik olib tashlanadi. HTTPS bo'lmagan
  manzilda kirish ekrani ogohlantiradi (productionda faqat HTTPS).
- `EXPO_PUBLIC_*` qiymatlari bundle ichiga kiradi — u yerga hech qanday sir yozilmaydi.
- Dev build (EAS yoki `npx expo run:android`) — biometrika va keyinchalik termo-printer uchun
  kerak bo'ladi; Expo Go'da Face ID cheklangan.

## Buyruqlar

| Buyruq (ildizdan) | Nima qiladi |
| --- | --- |
| `npm run dev:mobile` | Expo dev server |
| `npm run lint:mobile` | ESLint (eslint-config-expo) + Prettier tekshiruvi |
| `npm run typecheck:mobile` | `tsc --noEmit` |
| `npm run test:mobile` | Jest (jest-expo) + @testing-library/react-native |
| `npm run export:mobile` | `expo export --platform android` — JS bundle (build tekshiruvi), `dist/` |
| `npm run export:ios -w apps/mobile` | iOS bundle, `dist-ios/` |

CI: `.github/workflows/mobile.yml` (lint, typecheck, test, Android va iOS bundle).

## Tuzilma

```
index.ts                 registerRootComponent(App)
app.json                 Expo konfiguratsiyasi (uz.multishop.mobile, secure-store, local-auth plaginlari)
src/
  App.tsx                provayderlar: SafeArea, QueryClient, Services, I18n, Session, Lock
  config.ts              API manzili (EXPO_PUBLIC_API_URL), qulf vaqti
  services.tsx           API mijoz, endpointlar, PIN ombori, biometrika (testda soxtasi beriladi)
  api/                   client.ts (Bearer, single-flight refresh, problem+json, Idempotency-Key),
                         endpoints.ts, token-store.ts, receipt.ts (PDF → fayl → ulashish)
  auth/                  session.tsx (kirish/chiqish, /me), permissions.ts, phone.ts
  lock/                  pin.ts (PBKDF2 xesh), lock-state.ts (qoidalar), lock-context.tsx, biometrics.ts
  lib/                   sha256.ts (SHA-256/HMAC/PBKDF2, sof JS), secure-storage.ts, random.ts
  i18n/                  messages.ts (lotin); kirill @multishop/shared transliteratsiyasi bilan
  navigation/            RootNavigator.tsx (tablar + stacklar + qulf qatlami), tabs.ts, types.ts
  sale/cart-ops.ts       savat amallari (@multishop/shared/sale/cart ustida)
  customers/payment.ts   to'lov so'rovi
  reports/report-view.ts hisobot kataklarini formatlash
  screens/               auth, lock, home, sales, stock, customers, menu
  ui/                    components.tsx, hooks.ts (useSubmit, useCursorList, ...)
  test/harness.tsx       testlar uchun soxta Services va provayderlar
```

Umumiy (framework'siz) kod `packages/shared` da: API turlari, pul (decimal.js), xatolar (RFC 9457),
transliteratsiya, idempotency kaliti, savat hisob-kitobi, hisobot so'rovi.

## Bajarildi (MVP)

- Kirish (telefon + parol), PIN o'rnatish / ochish / almashtirish, barmoq izi / Face ID (FR-TIZ-03),
  1 daqiqadan ko'p fonda turganda qulf, 5 marta noto'g'ri PIN — chiqib ketish.
- **Bosh:** bugungi savdo va foyda (`cost.view` bilan), pul qoldig'i, muddati o'tgan qarzlar,
  kam qoldiq, kurs; eslatmalar ro'yxati va o'qilmaganlar soni.
- **Savdo:** yangi savdo (joy, chakana/ulgurji, nom/artikul/brend bo'yicha qidiruv (API'da shtrix-kod maydoni hali yo'q),
  qadoq/yarim qadoq/dona, chegirma `discount.give` bilan, mijoz, UZS/USD bir nechta to'lov,
  nasiya muddati, qadoq ochish tasdig'i, `POST /sales/preview` → `POST /sales` + Idempotency-Key);
  savdolar ro'yxati, tafsilot, chek PDF (80 mm / 58 mm / A4) yuklab olish va ulashish.
- **Ombor:** qoldiq (joy bo'yicha, "faqat kam qolganlar"), model qoldig'i (ochiq qadoqlar;
  partiyalar va tannarx faqat `cost.view` bilan), joylar o'rtasida ko'chirish (`transfer.create`).
- **Mijozlar:** qidiruv, qarz bo'yicha tartib, qarz/avans/muddati o'tgan qarz, tarix, to'lov qabul
  qilish (`payment.receive`) va to'lov cheki.
- **Menyu:** profil, til (lotin/kirill, serverga saqlanadi), xavfsizlik, 5 ta hisobot (savdo, kassa,
  qarzdorlar, eng yaxshi mijozlar, qoldiq — faqat ko'rish), chiqish.
- Tablar va amallar `/me` huquqlari bo'yicha yashiriladi (backend baribir tekshiradi).

## Qilinmadi (keyingi bosqichlar)

- **Termo-printer S-81** (Bluetooth/USB/Wi-Fi ESC/POS) — native modul va dev build kerak; hozir chek
  PDF sifatida tizim "Ulashish" oynasi orqali chiqariladi.
- **Telegram'ga to'g'ridan-to'g'ri yuborish** — hozir umumiy ulashish oynasi (Telegram shu yerda
  tanlanadi).
- **Push eslatmalar** (expo-notifications + backend token saqlash) — hozir eslatmalar ilova ochilganda
  va har 60 soniyada yangilanadi.
- **Oflayn rejim** — ADR-010 bo'yicha talab qilinmaydi; internet yo'q bo'lsa xato va "Qayta yuborish"
  (bir xil Idempotency-Key bilan) ko'rsatiladi.
- Shtrix-kod: API va bazada shtrix-kod maydoni yo'q (V2). Hozir qidiruv nom/artikul/brend bo'yicha;
  artikul shtrix-kodga yozilgan bo'lsa, skaner-klaviatura qidiruv maydoniga yozadi. Kamera skaneri yo'q.
- Qaytarish, almashtirish, brak, kirim, yetkazib beruvchilar, xarajatlar, katalog va mijozni tahrirlash,
  hujjatni bekor qilish, parolni tiklash (S-02), SMS — hozircha web panelda.
- EAS build/submit sozlamalari (`eas.json`), ilova ikonkasi va splash, do'kon nashri.
- Qurilmada E2E testlar (Maestro/Detox).
