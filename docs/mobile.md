# Mobil ilova — React Native (Expo)

Egasi 2026-12-15 da mobil ilova uchun Flutter o'rniga React Native'ni tanladi
([ADR-020](design/03-adr.md#adr-020-mobil-ilova--react-native-expo); ADR-001 va ADR-008 o'zgartirildi).
Kod: `apps/mobile`, ishga tushirish: [apps/mobile/README.md](../apps/mobile/README.md).
API shartnomasi — [docs/web-panel.md §7](web-panel.md) va `apps/api/src` kontrollerlari.

## 1. Arxitektura

| Qatlam | Tanlov |
| --- | --- |
| Platforma | Expo SDK 58 (managed), React Native 0.88, React 19.3, TypeScript strict (`noUncheckedIndexedAccess`) |
| Navigatsiya | React Navigation 7: pastki 5 tab (Bosh, Savdo, Ombor, Mijozlar, Menyu), har tabda native stack |
| Server holati | TanStack Query 5 (keshlash, kursor sahifalash — `useInfiniteQuery`, 4xx qayta so'ralmaydi) |
| Formalar | react-hook-form + zod (kirish, mijoz to'lovi); savat — oddiy holat + sof funksiyalar |
| Pul | decimal.js (`@multishop/shared/money`); JSON'da pul — satr, float hisob yo'q |
| Umumiy kod | `packages/shared` (`@multishop/shared`) — TS manba, build bosqichisiz; Metro va Next ikkalasi ham to'g'ridan-to'g'ri o'qiydi |
| Testlar | Jest 30 + jest-expo + @testing-library/react-native 14; tarmoq — faqat soxta `fetch` |
| Kamera, push (Sprint 6) | `expo-camera` (shtrix-kod skaneri), `expo-notifications` + `expo-device` + `expo-constants` (Expo push) |

`packages/shared` ga web paneldan ko'chirilgan sof (React'siz) kod: API turlari (`api-types`),
pul (`money`), sana/raqam formatlari (`format`), RFC 9457 xatolar (`problem`), Idempotency-Key
saqlovchi (`idempotency`), savat hisob-kitobi (`sale/cart`), hisobot so'rovi (`reports`), eslatma
matnlari (`notifications`), i18n (`i18n/translate`, `i18n/translit` — lotin → kirill). Web panel
endi shu paketdan import qiladi; xatti-harakati o'zgarmadi.

Provayderlar tartibi (`src/App.tsx`): `SafeAreaProvider` → `QueryClientProvider` → `ServicesProvider`
(API mijoz, endpointlar, PIN ombori, biometrika, push xizmati — testda soxtasi beriladi) → `I18nProvider` →
`SessionProvider` → `LockProvider` → `RootNavigator`.

`RootNavigator`: sessiya tekshirilmoqda → yuklanish; sessiya yo'q → Kirish; PIN yo'q → PIN o'rnatish;
aks holda tablar. Qulflanganda PIN ekrani tablar **ustida** (`absoluteFill`) chiqadi — ochiq ekranlar
va yarim to'ldirilgan savdo yo'qolmaydi.

## 2. Autentifikatsiya va tokenlar

- Web panel BFF va httpOnly cookie ishlatadi; mobil ilova API'ga **to'g'ridan-to'g'ri** ulanadi:
  `EXPO_PUBLIC_API_URL` + `/api/v1/...`, `Authorization: Bearer <access>`.
- `POST /auth/login {phone, password, deviceName}` → `{accessToken, refreshToken, expiresIn}`.
  Tokenlar faqat **expo-secure-store** da (iOS Keychain / Android Keystore,
  `WHEN_UNLOCKED_THIS_DEVICE_ONLY`) — AsyncStorage ishlatilmaydi; `android.allowBackup: false`.
- **401 → refresh:** `POST /auth/refresh {refreshToken}` (rotatsiya). Bir vaqtda kelgan bir nechta 401
  uchun bitta refresh (single-flight): qolgan so'rovlar shu va'dani kutadi, keyin yangi token bilan
  qayta yuboriladi. Agar so'rov yuborilgandan keyin token allaqachon yangilangan bo'lsa, refresh
  qilinmaydi (eski refresh token qayta ishlatilsa backend hamma sessiyalarni bekor qiladi).
- Refresh 400/401/403 bilan rad etilsa — tokenlar va PIN o'chiriladi, "Sessiya tugadi" bilan kirish
  ekrani. Tarmoq xatosida sessiya saqlanadi.
- **Chiqish:** `POST /auth/logout {refreshToken}` (Bearer bilan), javobdan qat'i nazar tokenlar, PIN va
  query keshi tozalanadi.
- Xatolar: `application/problem+json` → `ApiProblem` (`@multishop/shared/problem`), matn `errors.<code>`
  tarjimasidan; tarmoq xatosi — `NETWORK`. Kirishda 401 → "Telefon yoki parol noto'g'ri".
- **Idempotency-Key:** savdo, ko'chirish, mijoz to'lovi uchun kalit forma bo'yicha saqlanadi — xato
  bo'lsa "Qayta yuborish" **o'sha kalit** bilan ketadi (ikki marta yozilmaydi); muvaffaqiyatdan keyin
  yangi kalit.
- Huquqlar `GET /me` dagi `permissions` dan: tablar va tugmalar yashiriladi (backend baribir tekshiradi).
  Tannarx/foyda maydonlari `cost.view` bo'lmasa javobda yo'q — UI ularni ko'rsatmaydi.

## 3. PIN va biometrik qulf (FR-TIZ-03)

- Birinchi kirishdan keyin 4 raqamli PIN ikki marta kiritiladi; juda oddiy PIN (1111, 1234, 4321)
  qabul qilinmaydi. Barmoq izi / Face ID (expo-local-authentication) ixtiyoriy yoqiladi.
- PIN ochiq saqlanmaydi: `{v, salt (16 bayt), iterations, hash}` — **PBKDF2-HMAC-SHA256**,
  10 000 iteratsiya, secure-store'da. Solishtirish — doimiy vaqtli. Biometrik ma'lumot ilovaga ham,
  serverga ham chiqmaydi — faqat OS "ha/yo'q" javobi.
- Qulflanadi: ilova sovuq ochilganda va fonda **60 soniyadan** ko'p turganda.
- Ochish: PIN yoki biometrika (ekran ochilganda bir marta avtomatik so'raladi; qurilma paroli bilan
  chetlab o'tish o'chirilgan — zaxira yo'li ilova PIN'i).
- **5 marta noto'g'ri PIN** → chiqib ketiladi (tokenlar va PIN o'chiriladi), parol bilan qayta kirish.
  Urinishlar soni secure-store'da — ilovani qayta ochish hisobni nolga tushirmaydi.
- Menyu → Xavfsizlik: biometrikani yoqish/o'chirish, PIN almashtirish (avval joriy PIN tekshiriladi,
  noto'g'ri urinishlar umumiy hisobga qo'shiladi).

## 4. Ekranlar ↔ API

| Ekran (05-ekranlar.md) | API | Huquq |
| --- | --- | --- |
| S-01 Kirish | `POST /auth/login`, `GET /me` | — |
| S-03 PIN / biometrika | — (lokal) | — |
| S-10 Bosh sahifa | `GET /dashboard`, `GET /notifications/unread-count` (60 s) | `dashboard.view`, `notification.view` |
| S-11 Eslatmalar | `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all` | `notification.view` |
| S-20 Savdolar ro'yxati | `GET /sales` (kursor) | `sale.view` |
| S-21…S-25 Yangi savdo | `GET /locations`, `GET /products?q=`, `GET /products/barcode/{code}` (skaner), `GET /products/{id}`, `GET /customers?q=`, `POST /sales/preview` (300 ms debounce, bekor qilinadigan), `POST /sales` + Idempotency-Key | `sale.create` (+ `discount.give`, `pack.open`) |
| S-26 Savdo tafsiloti, chek | `GET /sales/{id}`, `GET /documents/{id}/receipt?format=80\|58\|a4&locale=` (PDF → fayl → ulashish) | `sale.view` |
| S-30 Qoldiq | `GET /stock?locationId&q&lowOnly` (kursor; `q` shtrix-kodga ham aniq mos keladi), skaner — `GET /products/barcode/{code}` | `stock.view` (+ `catalog.view` skaner) |
| S-31 Model qoldig'i | `GET /stock/products/{productId}?locationId`, `GET /products/{id}` | `stock.view` (+ `cost.view` partiyalar) |
| S-32 Ko'chirish | `POST /transfers` + Idempotency-Key | `transfer.create` |
| S-40 Mijozlar | `GET /customers?q&sort=name\|debt` (kursor) | `customer.view` |
| S-41 Mijoz kartochkasi | `GET /customers/{id}`, `GET /customers/{id}/timeline` | `customer.view` |
| S-43 To'lov qabul qilish | `POST /customer-payments` + Idempotency-Key, chek PDF | `payment.receive` |
| S-80 Menyu | `PATCH /me {locale}`, `POST /auth/logout`, push tugmasi — `POST/DELETE /me/push-devices` | — (push — `notification.view`) |
| Push (fon) | `POST /me/push-devices` (kirish + PIN'dan keyin), `DELETE /me/push-devices/{token}` (chiqishda) | `notification.view` |
| S-70 Hisobotlar (5 ta) | `GET /reports/{sales\|cash\|debtors\|top-customers\|stock}?currency&from&to&overdueOnly` | `report.view` |

Mobilda Import va Audit yo'q (05-ekranlar.md).

### Shtrix-kod skaneri (Sprint 6, docs/sprint-6.md)

- `src/scanner/BarcodeScanner.tsx` — modal oyna: `CameraView` (orqa kamera,
  `barcodeTypes: ean13, ean8, upc_a, upc_e, code128`) va kodni qo'lda kiritish maydoni.
- Kamera ruxsati birinchi ochilganda bir marta so'raladi. Rad etilsa — "Ruxsat berish" (tizim yana
  so'rashga ruxsat bersa) yoki "Sozlamalarni ochish"; qo'lda kiritish doim ishlaydi.
- `app.json` → `expo-camera` plagini: iOS ruxsat matni o'zbekcha, mikrofon so'ralmaydi
  (`microphonePermission: false`, `recordAudioAndroid: false`).
- Kod `@multishop/shared/barcode` qoidasi bilan tekshiriladi, bir kod 2 s ichida qayta qabul
  qilinmaydi (`scan-gate.ts`); `GET /products/barcode/{code}` (404 → "topilmadi").
- Savdo: aniq mos kelsa savatga darhol (1 qadoq / 1 juft / 1 dona), o'lcham noma'lum bo'lsa — usul
  tanlash paneli. Qidiruv maydoniga yozilgan kod (Enter) ham shunday ishlaydi; topilmasa oddiy
  qidiruv davom etadi.
- Qoldiq: joy tanlangan bo'lsa model qoldig'i ochiladi, aks holda ro'yxat kod bo'yicha filtrlanadi.

### Push bildirishnomalar (Sprint 6)

- `src/push/push.ts` — `PushService`: ruxsat, token, ro'yxatdan o'tish/o'chirish, Menyu tugmasi;
  `src/push/native.ts` — Expo modullari ustidan yupqa qatlam (testda soxtasi);
  `src/push/routes.ts` — `data.route` → tab va ekran; `src/push/usePush.ts` — RootNavigator hook'i.
- Kirish **va** PIN ochilgandan keyin (faqat `notification.view` bo'lsa) bir marta: haqiqiy qurilma
  (`expo-device`) → `projectId` → ruxsat (**bir marta** so'raladi, rad etilsa qayta so'ralmaydi —
  faqat Menyu'dagi tugma orqali) → Android kanali `default` → Expo token → `POST /me/push-devices`.
- **EAS projectId majburiy:** token `getExpoPushTokenAsync({projectId})` bilan olinadi, `projectId` —
  `app.json` dagi `expo.extra.eas.projectId` (yoki EAS build'dagi `easConfig.projectId`). Hozir yo'q:
  egasi `npx eas init` (Expo akkaunti bilan) qilishi, so'ng EAS'da FCM (Android) va APNs (iOS)
  kalitlarini sozlashi kerak. `projectId` bo'lmasa ro'yxatdan o'tish o'tkazib yuboriladi va dev
  rejimida konsolga ogohlantirish chiqadi. Expo Go'da (SDK 53+) Android push ishlamaydi — dev build kerak.
- Chiqishda token avval serverdan o'chiriladi (`DELETE /me/push-devices/{token}`), keyin
  `POST /auth/logout`. Bildirishnoma bosilsa — `data.route` ekrani qulf ochilgach ochiladi
  (mijoz kartochkasi, mijozlar qarz bo'yicha, model qoldig'i, kam qoldiq ro'yxati, bildirishnomalar).
- Menyu → "Bildirishnomalar" → **"Push bildirishnomalar"** tugmasi (qurilmada saqlanadi, standart yoqiq).

## 5. Tekshiruvlar

```bash
npm run lint:mobile        # ESLint (eslint-config-expo, flat) + Prettier
npm run typecheck:mobile   # tsc --noEmit
npm run test:mobile        # Jest: API mijoz, pul, savat, PIN, i18n, ekranlar, skaner, push (mock)
npm run export:mobile      # expo export --platform android (build tekshiruvi; native build yo'q)
```

CI: `.github/workflows/mobile.yml` — `apps/mobile/**` yoki `packages/**` o'zgarganda: `npm ci`,
shared lint/typecheck/test, mobil lint, typecheck, test, Android va iOS bundle.

## 6. Standart tanlovlar (egasi o'zgartirishi mumkin)

1. **Navigatsiya — React Navigation 7**, Expo Router emas: kamroq bog'liqlik, ekranlarni testda
   alohida chizish oson. Keyin Expo Router'ga o'tish faqat `navigation/` papkasiga ta'sir qiladi.
2. **React 19.3.1** — web panel bilan bir xil versiya (monorepoda bitta React nusxasi). Expo SDK 58
   19.3.0 ni tavsiya qiladi; patch farqi bundle va testlarda muammo bermadi. Expo'ning versiya
   tekshiruvi (`expo install --check`) ogohlantirishi mumkin.
3. **PIN — 4 raqam**, oddiy PIN'lar (bir xil raqamlar, ketma-ket) taqiqlangan; **5 noto'g'ri urinish →
   chiqib ketish**; **qulf vaqti — 60 soniya** fonda (`src/config.ts`, `LOCK_TIMEOUT_MS`).
4. **PIN xeshi — PBKDF2-HMAC-SHA256, 10 000 iteratsiya**, sof JS (yangi native paket qo'shmaslik
   uchun). Telefon CPU'sida ~0,1–0,3 s. Tuz `crypto.getRandomValues` dan; u yo'q muhitda
   `Math.random` ga tushadi (Hermes'da `getRandomValues` bor).
5. **Biometrika qurilma paroliga tushmaydi** (`disableDeviceFallback: true`) — zaxira yo'li ilova PIN'i.
6. **Kirill tarjima** ishga tushishda lotin matnlaridan `@multishop/shared` transliteratsiyasi bilan
   yasaladi (web'dagi kabi); hisobot ustun nomlari ham kirillga o'giriladi. Til tanlovi `PATCH /me`
   bilan serverda saqlanadi.
7. **Chek** — PDF (80 mm standart, 58 mm, A4) cache papkasiga yoziladi va tizim "Ulashish" oynasi
   ochiladi (Telegram, printer ilovasi va h.k.). Termo-printerga to'g'ridan-to'g'ri chop etish yo'q.
8. **Hisobotlar** — faqat 5 ta (savdo, kassa, qarzdorlar, eng yaxshi mijozlar, qoldiq), faqat ko'rish,
   davr standarti — joriy oy boshidan bugungacha; telefonda 100 qatorgacha ko'rsatiladi
   (to'liq jadval va eksport — web panelda).
9. **Mijoz to'lovi** — standart qarz valyutasi: qarzi bor birinchi valyuta; boshqa valyutada to'lash
   mumkin (server hujjat kursi bilan o'giradi); qarzdan ortiq summa avansga o'tishi haqida ogohlantirish.
10. **Mahsulot qidiruvi** nom, artikul, brend va shtrix-kod (aniq) bo'yicha (`GET /products?q=`).
    Kamera skaneri va push standartlari — [docs/sprint-6.md §4](sprint-6.md).
11. **Bundle ID** — `uz.multishop.mobile` (iOS va Android), URL sxemasi `multishop`.
12. **Tab ikonkalari** — oddiy belgilar (qo'shimcha ikon paketi o'rnatilmadi).
13. **Jest 30** mobil uchun (jest-expo 58 talabi). Repo ildizida Jest 30 ko'tarildi, `apps/api` o'z
    Jest 29 nusxasini oladi (lockfile'da `apps/api/node_modules/jest`); API testlari o'zgarishsiz o'tadi.
14. **Server manzili** — `EXPO_PUBLIC_API_URL` (bundle vaqtida), ilova ichida o'zgartirilmaydi;
    HTTPS bo'lmasa kirish va menyu ekranida ogohlantirish.

## 7. Qilinmagan / xavflar

- Termo-printer S-81 (ESC/POS, Bluetooth/USB/Wi-Fi) — dev build va native modul; printer modeli
  hali tanlanmagan (ADR risk jadvali).
- Telegram'ga to'g'ridan-to'g'ri yuborish, oflayn rejim (ADR-010 — talab emas).
- Push: EAS loyihasi (`projectId`), FCM/APNs kalitlari hali yo'q — push faqat ular sozlangach
  ishlaydi; kamera skaneri va push haqiqiy qurilmada sinalmagan.
- Qaytarish/almashtirish/brak, kirim, yetkazib beruvchilar, xarajatlar, katalog va mijoz tahriri,
  hujjat bekor qilish, parol tiklash (S-02) — web panelda.
- Qurilmada sinov o'tkazilmadi (bu muhitda native build yo'q): `expo/fetch` orqali PDF
  `arrayBuffer`, secure-store va biometrika faqat unit testlarda soxta obyektlar bilan tekshirildi.
  Birinchi haqiqiy qurilma sinovida tekshirish kerak.
- EAS build profillari, ikonka/splash, do'konlarga chiqarish.

## 8. Ranglar (egasi tanlagan, 15-dekabr)

Yo'nalish: zamonaviy oq fon + binafsha urg'u (`#7C3AED`), burchak radiusi 10. Ekranlar tuzilishi
o'zgarmadi — faqat ranglar tokenlarga o'tkazildi.

- **Yagona manba:** `packages/shared/src/theme.ts` (`palette`, `theme.radius`). Rangni shu yerda
  o'zgartiring. `apps/mobile/src/theme.ts` undan ekranlar ishlatadigan nomlarni beradi: `primary`,
  `primaryHover`, `primaryActive`, `primarySoft`, `primaryBorder`, `primaryText`, `bg`, `card`,
  `border`, `text`, `text2`, `text3` (`muted` = `text2`), `success/successBg` (to'langan),
  `warning/warningBg` (nasiya), `danger/dangerBg` (qarz, xato).
- Ekranlarda qattiq yozilgan hex rang yo'q — hammasi `colors.*` orqali. Pastki tab: faol — `primary`,
  nofaol — `text3`. Navigatsiya mavzusi (sarlavha foni/matni — `card`/`text`, urg'u — `primary`),
  `Switch` va "tortib yangilash" ham tokenlardan.
- Web panel xuddi shu qiymatlarni CSS o'zgaruvchilari sifatida saqlaydi (`apps/web/src/app/globals.css`,
  docs/web-panel.md §11); ikkalasi bir xilligini web testi tekshiradi.
- **Shrift:** mobil hozircha tizim shriftida (Android — Roboto, iOS — SF). Inter uchun
  `expo-font` + `@expo-google-fonts/inter` kerak va har bir matn uslubiga `fontFamily` (har bir
  qalinlik alohida shrift nomi: `Inter_400Regular`, `Inter_600SemiBold`, …) qo'yish lozim — bu
  ko'rinishni o'zgartiradigan alohida ish, egasi qaroriga qoldirildi. Shrift nomi `theme.fontFamily` da.
