# Sprint 6 — shtrix-kod (skaner) va push bildirishnomalar

Ikki yangi imkoniyat: tovarga **shtrix-kod** biriktirish va uni web (USB skaner) hamda mobil
(kamera) orqali savdo/qoldiqda ishlatish; ilova ichidagi eslatmalarni telefonga **Expo push**
orqali yuborish. Termo-printer (S-81) bu sprintga kirmaydi — ochiq ish sifatida qoldi.

**Sxema o'zgarishi** — faqat additiv, ikki migratsiya (mavjud jadval va ustunlar o'zgarmadi):

| Migratsiya | Nima qo'shildi |
| --- | --- |
| `20261215120000_product_barcode` | `BarcodeUnit` enum (`PACK`, `UNIT`), `ProductBarcode` jadvali: `id, companyId, productId → Product (ON DELETE CASCADE), code, unit, size ('' standart), createdAt`; `UNIQUE (companyId, code)`, indeks `productId` |
| `20261215120100_push_device` | `PushDevice` jadvali: `id, companyId, userId, expoPushToken (UNIQUE), platform, locale (Locale?), createdAt, lastSeenAt, disabledAt?`; indekslar `userId`, `companyId` |

`npx prisma migrate diff --from-migrations … --to-schema-datamodel …` — bo'sh (sxema va
migratsiyalar mos), ikkala migratsiyada faqat `CREATE TYPE / TABLE / INDEX` va FK.

## 1. Shtrix-kod

### Ma'lumot modeli

Kod **sotiladigan birlikka** tegishli, shuning uchun alohida `ProductBarcode` jadvali (bitta
ustun emas): bir model uchun bir nechta kod bo'lishi tabiiy — har o'lchamning o'z EAN'i, qadoq
(qutining) kodi, yetkazib beruvchi almashganda yangi kod.

- `unit = PACK` — butun qadoq (faqat `PACKED` tovar, `size = ''`). Skanerlanganda 1 to'liq qadoq.
- `unit = UNIT` — juft/dona. `PACKED` tovarda `size` majburiy va qadoq konfiguratsiyasidagi
  o'lchamlardan biri bo'lishi kerak (1 juft); `PIECE` tovarda `size` — o'lcham yoki `''`
  (o'lchamsiz dona).
- Kod kompaniya ichida noyob. GTIN'ning teng kuchli ko'rinishlari ham band hisoblanadi
  (UPC-A `036000291452` = EAN-13 `0036000291452` = GTIN-14 `00036000291452`; UPC-E ↔ UPC-A).

### Kod qoidasi (`packages/shared/src/barcode.ts`, API'da aynan nusxasi)

1. Bo'shliqlar olib tashlanadi, harflar katta qilinadi.
2. Faqat raqam va uzunligi **8, 12, 13 yoki 14** bo'lsa — EAN-8 / UPC-E, UPC-A, EAN-13, GTIN-14:
   **nazorat raqami** (mod 10) to'g'ri bo'lishi shart. 8 raqamli kod EAN-8 yoki UPC-E deb qabul
   qilinadi (ikkalasi ham bir xil nazorat raqamiga ega bo'lishi mumkin).
3. Aks holda — **ichki kod**: `[A-Z0-9-]`, 4–32 belgi (masalan `INT-0001`, Code 128 yorliqlar).
   Raqamli kodlar 8/12/13/14 uzunlikda bo'lsa, nazorat raqamisiz ichki kod sifatida **qabul
   qilinmaydi** (adashib yozilgan EAN tutib qolinadi).

API `apps/api/src/catalog/barcodes/barcode-rules.ts` ishlatadi (API `@multishop/shared` ga
bog'lanmagan); `barcode-rules.spec.ts` ~420 ta kirish bo'yicha shared nusxa bilan bir xil
natijani tekshiradi.

### Endpointlar

| Metod | Yo'l | Ruxsat | So'rov / javob |
| --- | --- | --- | --- |
| POST | /products | catalog.manage | `+barcodes?: [{code, unit: PACK\|UNIT, size?}]` (≤ 100, kodlar takrorlanmasin) |
| PATCH | /products/{id} | catalog.manage | `barcodes` berilsa — ro'yxat **to'liq almashtiriladi** (`[]` — hammasi o'chadi); berilmasa o'zgarmaydi |
| GET | /products, /products/{id} | catalog.view | `Product.barcodes[{code, unit, size}]` (unit, size, code bo'yicha tartiblangan) |
| GET | /products?q= | catalog.view | `q` endi kodga ham **aniq** mos keladi (GTIN ko'rinishlari bilan) |
| GET | /stock?q= | stock.view | xuddi shunday — kod bo'yicha qoldiq qatorlari |
| GET | /products/barcode/{code} | catalog.view | **yangi.** `{product: Product, match: {code, unit, size}}`; kod noto'g'ri — 400 (`errors[].field = code`), topilmadi — 404. Nofaol tovar ham qaytadi |

Xatolar: band kod — **409 `BARCODE_TAKEN`** ("Bu shtrix-kod boshqa tovarga biriktirilgan"),
`errors[{code, productId}]`; poyga holatida Prisma P2002 ham shu kodga aylantiriladi.
Qoida buzilishi (PACK donali tovarda, o'lcham yo'q/konfiguratsiyada yo'q, bir so'rovda bir xil
kod) — 400 `VALIDATION`, maydon `barcodes.{i}.code|unit|size`.

Tovar turi `PACKED → PIECE` ga o'zgarsa va `barcodes` berilmasa, `PACK` kodlar o'chiriladi.

### Web (`apps/web`)

- Model kartochkasi (yaratish/tahrir): "Shtrix-kodlar" bo'limi — kod, birlik (qadoq / juft-dona),
  o'lcham; mijoz tomonda shared qoidasi bilan tekshiriladi. Kod maydonida Enter formani yubormaydi
  (USB skaner Enter bosadi).
- Yangi savdo: qidiruv maydonida Enter (USB skaner kod + Enter) → kod to'g'ri bo'lsa
  `GET /products/barcode/{code}`; aniq mos kelsa **savatga darhol** qo'shiladi (1 qadoq / 1 juft /
  1 dona), o'lchami noma'lum yoki tovar nofaol bo'lsa — usul tanlash paneli, topilmasa — oddiy
  matnli qidiruv davom etadi va ogohlantirish chiqadi.
- Katalog ro'yxati: Enter bilan kod — model kartochkasi ochiladi.
- Mantiq: `@multishop/shared/sale/scan` (`resolveBarcodeScan`), `src/lib/barcodes.ts`; Vitest testlari.

### Mobil (`apps/mobile`)

- Savdo va Qoldiq ekranlarida **"Skanerlash"** tugmasi: `expo-camera` `CameraView`,
  `barcodeTypes: ean13, ean8, upc_a, upc_e, code128`, orqa kamera. Ruxsat birinchi ochilganda
  so'raladi (o'zbekcha matn `app.json` plaginida); butunlay rad etilsa — "Sozlamalarni ochish"
  va kodni **qo'lda kiritish** maydoni (kamera bo'lmasa ham ishlaydi). Bir kodni kamera qayta-qayta
  ko'rsa — 2 s ichida e'tiborsiz.
- Savdo: skaner yoki qidiruv maydoniga yozilgan kod → savatga darhol / usul tanlash / "topilmadi".
- Qoldiq: joy tanlangan bo'lsa — model qoldig'i ochiladi, "Barcha joylar" da — ro'yxat shu kod
  bo'yicha filtrlanadi.

### Import

`apps/api` dagi import (FR-TIZ-09) faqat boshlang'ich qoldiq/mijoz/yetkazib beruvchi yuklaydi va
tovarni artikul+rang bo'yicha **mavjud** katalogdan topadi (tovar yaratmaydi). Shtrix-kod ustuni
qo'shilmadi — kodlar model kartochkasida kiritiladi. Kerak bo'lsa keyingi sprintda alohida
"katalog importi" sifatida.

## 2. Push bildirishnomalar

### API (`apps/api/src/push`)

| Metod | Yo'l | Ruxsat | So'rov / javob |
| --- | --- | --- | --- |
| POST | /me/push-devices | kirgan | `{expoPushToken: "ExponentPushToken[…]" \| "ExpoPushToken[…]", platform: ios\|android, locale?}` → 200 `{id, expoPushToken, platform, locale, createdAt, lastSeenAt}`. Token bo'yicha upsert — takror yuborish xavfsiz (Idempotency-Key shart emas); boshqa foydalanuvchida bo'lgan token joriy foydalanuvchiga o'tadi, `disabledAt` tozalanadi |
| DELETE | /me/push-devices/{token} | kirgan | 204; faqat o'z tokeni o'chiriladi, topilmasa ham 204 |

- `PushService` Expo push HTTP API'ga global `fetch` bilan yuboradi:
  `https://exp.host/--/api/v2/push/send` (≤ 100 xabar bir so'rovda),
  `https://exp.host/--/api/v2/push/getReceipts` (≤ 1000 id). `EXPO_ACCESS_TOKEN` bo'lsa
  `Authorization: Bearer`. Chipta yoki kvitansiyada `DeviceNotRegistered` → qurilma
  `disabledAt` bilan o'chiriladi. Bitta paket xatosi qolganlarini to'xtatmaydi.
- Eslatmalar moduli bilan bog'lanish: `NotificationsService` yangi eslatma yaratganda (muddati
  o'tgan qarz, kam qoldiq, eskirgan kurs) tranzaksiyadan **keyin** push navbatga qo'yiladi
  (fire-and-forget — push xatosi eslatma yaratishni buzmaydi).
- Qabul qiluvchilar: kompaniyaning `notification.view` huquqi bor **faol** foydalanuvchilarining
  faol qurilmalari (eslatmalar kompaniya darajasida, foydalanuvchiga biriktirilmagan).
- Matn foydalanuvchi tilida (`User.locale`): lotin shablon, kirill — API'dagi transliteratsiya.
- `data`: `{notificationId, type, route}`; `route` — mobil ekran:
  - OVERDUE_DEBT: 1 mijoz → `{screen: CustomerDetail, params: {id}}`, bir nechta →
    `{screen: CustomersList, params: {sort: debt}}`;
  - LOW_STOCK: 1 tovar → `{screen: ProductStock, params: {productId, locationId}}`, bir nechta →
    `{screen: StockList, params: {lowOnly: true}}`;
  - RATE_STALE → `{screen: Notifications}`.
- Kvitansiyalar har 5 daqiqada (`@Cron`, testda o'chiq), chiptadan 15 daqiqa keyin tekshiriladi.

### Mobil (`apps/mobile/src/push`)

- Kirish **va PIN qulfi ochilgandan** keyin, foydalanuvchida `notification.view` bo'lsa, bir marta:
  qurilma tekshiruvi (`expo-device`, emulyatorda o'tkazib yuboriladi) → `projectId`
  (`expo-constants`: `expo.extra.eas.projectId`) → ruxsat (**faqat bir marta** so'raladi;
  rad etilsa qayta so'ralmaydi) → Android kanali `default` → `getExpoPushTokenAsync` →
  `POST /me/push-devices`.
- `projectId` yo'q bo'lsa ro'yxatdan o'tish o'tkazib yuboriladi va dev rejimida ogohlantirish
  chiqadi. **Egasi EAS loyihasini yaratishi kerak** (`npx eas init` — `app.json` ga
  `expo.extra.eas.projectId` yoziladi), aks holda push ishlamaydi.
- Chiqishda (`Menyu → Chiqish`, PIN 5 marta noto'g'ri) token avval serverdan o'chiriladi,
  keyin `POST /auth/logout`.
- Bildirishnoma bosilganda (ilova ochiq, fonda yoki yopiq bo'lsa ham) `data.route` bo'yicha ekran
  ochiladi — qulf ochilgach. Noma'lum yoki ruxsat yo'q ekran → Bildirishnomalar ro'yxati.
- Ilova ochiq turganda banner ovozsiz ko'rsatiladi.
- Menyu → **"Push bildirishnomalar"** tugmasi: o'chirish — token serverdan o'chadi va qayta
  ro'yxatdan o'tmaydi; yoqish — ruxsat yana so'raladi (tizim ruxsat bersa), yoqib bo'lmasa sababi
  ko'rsatiladi va tugma o'chiq qoladi.

### Muhit o'zgaruvchilari (`apps/api/.env.example`)

| O'zgaruvchi | Standart | Ma'nosi |
| --- | --- | --- |
| `PUSH_ENABLED` | `false` | `true` bo'lsagina Expo'ga so'rov ketadi; aks holda push jim o'tkazib yuboriladi (prod'da o'chiq bo'lsa ishga tushishda ogohlantirish) |
| `EXPO_ACCESS_TOKEN` | — | ixtiyoriy; Expo loyihasida "Enhanced push security" yoqilgan bo'lsa kerak |

CI (`.github/workflows/ci.yml`) API testlarida `PUSH_ENABLED: 'false'`; testlarda `fetch` mock.

## 3. Qo'shilgan paketlar

Faqat `apps/mobile` ga, rasmiy Expo paketlari (npm): `expo-camera ~58.0.15`,
`expo-notifications ~58.1.11`, `expo-device ~58.0.5`, `expo-constants ~58.0.16`.
API va web'ga yangi paket qo'shilmadi.

## 4. Standart tanlovlar (egasi o'zgartirishi mumkin)

1. **Kodlar alohida jadvalda** (`ProductBarcode`), bir tovarga ko'p kod; qadoq kodi (`PACK`) va
   juft/dona kodi (`UNIT` + o'lcham).
2. **Kod normallashtiriladi** — bo'shliqsiz, katta harf. Noyoblik kompaniya ichida va GTIN
   ko'rinishlari bo'yicha (UPC-A = EAN-13 bosh 0 bilan va h.k.).
3. **Ruxsat etilgan kodlar** — EAN-8/UPC-E, UPC-A, EAN-13, GTIN-14 (nazorat raqami bilan) yoki
   ichki kod `[A-Z0-9-]{4,32}`.
4. **PATCH `barcodes`** — to'liq almashtirish (alohida qo'shish/o'chirish endpointi yo'q).
5. **Donali tovarda o'lcham** kodga yozilganda tovar o'lchamlari bilan solishtirilmaydi;
   savdoda o'lcham faol o'lchamlar orasida bo'lmasa — avtomatik qo'shilmaydi, usul tanlash ochiladi.
6. **Tovar turi o'zgarsa** (qadoqli → donali) qadoq kodlari o'chiriladi.
7. **Qidiruv endpointi** — `GET /products/barcode/{code}`, huquq `catalog.view` (katalog qidiruvi
   bilan bir xil). Kod noto'g'ri — 400, topilmadi — 404, nofaol tovar qaytadi (mijoz uni savatga
   qo'shmaydi, panel ochadi).
8. **Skanerdan savatga** — har skan 1 qadoq / 1 juft / 1 dona; bir xil qator bo'lsa miqdor oshadi
   (mavjud savat qoidasi).
9. **Web:** USB skaner = klaviatura (kod + Enter); alohida "skaner rejimi" yo'q.
10. **Mobil skaner** — EAN-13, EAN-8, UPC-A, UPC-E, Code 128; orqa kamera; mikrofon ruxsati
    so'ralmaydi (`microphonePermission: false`, `recordAudioAndroid: false`); bir kod 2 s ichida
    qayta qabul qilinmaydi; skandan keyin oyna yopiladi.
11. **Qoldiq ekranida skan** — joy tanlangan bo'lsa model qoldig'i, aks holda kod bo'yicha filtr.
12. **Push qabul qiluvchilari** — `notification.view` bor faol foydalanuvchilar; matn
    foydalanuvchi tilida (`User.locale`), `PushDevice.locale` faqat ma'lumot uchun.
13. **Bitta foydalanuvchiga 10 tagacha faol qurilma**; ortig'i (eng eski `lastSeenAt`) o'chiriladi.
14. **Push xatosi qayta yuborilmaydi** (log yoziladi); kvitansiya 15 daqiqadan keyin, har 5 daqiqada,
    24 soatgacha tekshiriladi; kutilayotgan kvitansiyalar **xotirada** (≤ 10 000).
15. **Matn uzunligi** — tana 178 belgigacha qisqartiriladi; sarlavhalar: "Muddati o'tgan qarzlar",
    "Kam qoldiq", "Valyuta kursi eskirgan".
16. **`POST /me/push-devices` → 200** (201 emas — upsert), Idempotency-Key talab qilinmaydi;
    `DELETE` har doim 204.
17. **Mobil ruxsat** — kirish + PIN'dan keyin bir marta so'raladi; rad etilsa faqat Menyu'dagi
    tugma orqali qayta so'raladi. Push standart **yoqilgan** (Menyu'da o'chiriladi); tanlov
    qurilmada saqlanadi (foydalanuvchi almashsa ham).
18. **Ilova ochiq turganda** banner ko'rsatiladi, ovoz va belgi (badge) yo'q; Android kanali
    `default` (`DEFAULT` muhimlik), rang `#1d4ed8`.
19. **Bosilgan bildirishnoma** — `data.route` dagi ma'lum 5 ekran; noma'lumi → Bildirishnomalar.

## 5. Testlar

- Shared (Vitest): `barcode.test.ts` (GTIN, UPC-E ↔ UPC-A, ichki kod, nomzodlar),
  `sale/cart.test.ts` (`itemFromBarcode`), `sale/scan.test.ts`.
- API unit: `barcode-rules.spec.ts` (shared bilan tenglik), `push.spec.ts` (100 talik paketlar,
  `DeviceNotRegistered` chipta va kvitansiyada, `PUSH_ENABLED` o'chiq, Bearer token, xato
  paket, kvitansiya kechikishi, foydalanuvchi tili, marshrutlar, matn qisqartirish). Haqiqiy tarmoq yo'q — `fetch` mock.
- API e2e: `barcodes-push.e2e-spec.ts` — kod qo'shish/almashtirish/o'chirish, 409 `BARCODE_TAKEN`
  (GTIN ko'rinishlari bilan), qoida xatolari, `/products/barcode/{code}` (UPC-A ↔ UPC-E ↔ EAN-13),
  `q` qidiruvi (katalog va qoldiq), huquqlar, qadoqli → donali o'tish; push qurilma
  ro'yxatdan o'tish (upsert), tekshiruv va avtorizatsiya, boshqa foydalanuvchiga o'tish,
  kunlik eslatma → `notification.view` egalarining qurilmalariga push.
- Web (Vitest): `lib/barcodes.test.ts`.
- Mobil (Jest, `expo-camera` va `expo-notifications` mock): `scanner/scanner.test.tsx`
  (ruxsat, rad etish, qo'lda kiritish, savatga qo'shish, qoldiq), `push/push.test.ts`
  (ruxsat bir marta, projectId yo'q, emulyator, o'chirish/yoqish, bosish), `push/push-app.test.tsx`
  (PIN'dan keyin ro'yxatdan o'tish, bosish → mijoz kartochkasi, chiqishda o'chirish, Menyu tugmasi).

## 6. Bajarilmadi / xavflar

- **Termo-printer (S-81)** — sprintga kirmadi, ochiq ish (ESC/POS, Bluetooth/USB, dev build).
- **EAS loyihasi yo'q** — `expo.extra.eas.projectId` egasi tomonidan qo'shilishi kerak; FCM
  (Android) va APNs (iOS) kalitlari EAS'da sozlanadi. Push haqiqiy qurilmada sinalmagan.
- Kamera skaneri haqiqiy qurilmada sinalmagan (bu muhitda native build yo'q). iOS UPC-A ni
  EAN-13 (bosh 0) ko'rinishida qaytaradi — server GTIN ko'rinishlarini teng ko'radi.
- Kutilayotgan kvitansiyalar xotirada — server qayta ishga tushsa yo'qoladi (keyingi yuborishdagi
  chiptada `DeviceNotRegistered` baribir tutiladi). Bir nechta instansda har biri o'z
  kvitansiyasini tekshiradi.
- Sessiya muddati tugab chiqilganda (refresh rad etilgan) token serverdan o'chirilmaydi (avtorizatsiya
  yo'q); keyingi kirishda shu qurilma yangi foydalanuvchiga o'tadi.
- Mobil skan `catalog.view` talab qiladi (katalog qidiruvi bilan bir xil); huquq bo'lmasa xato
  chiqadi.
- Kod importi (Excel) yo'q — yuqoriga qarang.
