# Web panel (apps/web)

Egasi uchun veb panel (ADR-002: Next.js). Ishga tushirish, muhit o'zgaruvchilari va buyruqlar:
[`apps/web/README.md`](../apps/web/README.md).

## 1. Texnologiyalar

| Qism | Tanlov |
| --- | --- |
| Freymvork | Next.js 15.5 (App Router), React 19, TypeScript strict (`noUncheckedIndexedAccess`) |
| Uslub | Tailwind CSS v4 |
| Server holati | TanStack Query 5 (ro'yxatlar `useInfiniteQuery` + kursor) |
| Formalar | react-hook-form + zod (murakkab hujjat formalari — oddiy `useState`) |
| Pul | decimal.js (`@multishop/shared/money`, `packages/shared`) — JS `number` bilan hisob yo'q |
| Testlar | Vitest + Testing Library (jsdom) |

Qo'shimcha UI kutubxonasi yo'q: komponentlar `src/components/ui.tsx` da.

## 2. Kirish va tokenlar (BFF)

Brauzer backendga to'g'ridan-to'g'ri bormaydi. Hamma so'rov Next.js route handlerlari orqali o'tadi:

| Yo'l | Vazifa |
| --- | --- |
| `POST /api/auth/login` | `POST /api/v1/auth/login` ni chaqiradi, tokenlarni cookie'ga yozadi; javobda token yo'q |
| `POST /api/auth/refresh` | refresh token bilan `POST /api/v1/auth/refresh` (rotatsiya), yangi juftlikni yozadi |
| `POST /api/auth/logout` | backendda refresh'ni bekor qiladi, cookie'larni o'chiradi |
| `/api/bff/<yo'l>` | `/api/v1/<yo'l>` ga proksi, `Authorization: Bearer` cookie'dan qo'shiladi |

Cookie'lar:

| Nomi | Mazmuni | Xususiyatlari |
| --- | --- | --- |
| `ms_at` | access token (15 daqiqa) | httpOnly, `path=/api`, SameSite=Lax, prod'da Secure |
| `ms_rt` | refresh token (30 kun) | httpOnly, `path=/api/auth`, SameSite=Strict, prod'da Secure |
| `ms_sv` | sessiya versiyasi (maxfiy emas) | middleware va tablar orasida refresh muvofiqlashtirish uchun |
| `ms_locale` | interfeys tili | server render tilini bilishi uchun |

**Nega localStorage emas:** tokenlar JavaScript'ga umuman ko'rinmaydi, shuning uchun XSS bo'lsa ham
o'g'irlab bo'lmaydi; refresh token faqat `/api/auth/*` ga yuboriladi. Backendda CORS sozlanmagan —
BFF bir domen ichida ishlagani uchun CORS kerak emas. CSRF himoyasi: SameSite cookie + GET'dan
boshqa barcha BFF va auth so'rovlarida majburiy `x-ms-csrf: 1` sarlavhasi (oddiy HTML forma yoki
boshqa saytdan yuborilgan so'rov uni qo'sha olmaydi). BFF `auth/*` yo'llarini o'tkazmaydi
(`auth/password-reset/*` dan tashqari), `..` va bo'sh segmentlarni rad etadi.

**Refresh mantig'i** (`lib/api/client.ts`, testlangan):

1. So'rov 401 qaytarsa — bitta umumiy refresh va'dasi (bir vaqtda 10 ta 401 bo'lsa ham bitta refresh).
2. Brauzerda Web Locks (`multishop-refresh`) orqali tablar orasida ham bitta refresh; boshqa tab
   allaqachon yangilagan bo'lsa (`ms_sv` o'zgargan) — refresh qilinmaydi, so'rov qayta yuboriladi.
3. So'rov **bir marta** qayta yuboriladi. Refresh muvaffaqiyatsiz yoki qayta urinish yana 401 —
   sessiya tugadi: kesh tozalanadi, `/login?expired=1&next=...` ga yo'naltiriladi (`next` faqat ichki yo'l).

Parolni tiklash (S-02): telefon → SMS kod → yangi parol, `auth/password-reset/*` orqali.

## 3. API qatlami

- **Bitta joy:** barcha turlar `@multishop/shared/api-types` (`packages/shared/src/api-types.ts`), barcha endpointlar `src/lib/api/endpoints.ts`.
  Backend tayyor bo'lgach faqat shu ikki fayl moslashtiriladi.
- **Xatolar:** RFC 9457 `application/problem+json` → `ApiProblem` (`@multishop/shared/problem`).
  Xabar `errors.<CODE>` kalitidan olinadi (06-spetsifikatsiyadagi biznes kodlarining hammasi tarjima
  qilingan); `STOCK_INSUFFICIENT` qatorlari ("Model · o'lcham: kerak N, bor M"), `VALIDATION`
  maydonlari, `TRANSFER_FORM_INVALID` qator raqamlari tafsilot sifatida chiqadi. Tarmoq xatosida
  "Qayta yuborish" tugmasi.
- **PHONE_DUPLICATE_WARNING (409):** mijoz va yetkazib beruvchi formalarida "Baribir saqlash" oynasi;
  tasdiqlansa xuddi shu ma'lumot `confirmDuplicate: true` bilan qayta yuboriladi
  (`components/duplicate.tsx`).
- **Idempotency-Key:** hujjat yaratuvchi har bir so'rovga (kirim, ko'chirish, savdo, to'lov, import va
  h.k.). Ma'lumot o'zgarmasa "Qayta yuborish" o'sha kalitni ishlatadi, muvaffaqiyatdan keyin yangisi
  (`@multishop/shared/idempotency`, `lib/use-submit.ts`).
- **Sahifalash:** ro'yxatlar `?cursor=&limit=` bilan, "Yana yuklash" tugmasi (`components/list.tsx`).
- **Pul:** API'dan satr keladi, hisob decimal.js'da (ROUND_HALF_UP), ko'rsatish: `144 000 so'm`,
  `$1 250.50` (ming ajratgich — bo'sh joy).
- **Vaqt:** server UTC, ko'rsatish `Asia/Tashkent`.
- **Tannarx** maydonlari serverdan `cost.view` bo'lmasa kelmaydi — UI ham ularni ko'rsatmaydi.

## 4. Ruxsatlar va menyu

`GET /me` dagi `permissions` bo'yicha chap menyu filtrlanadi (`lib/nav.ts`): ruxsatsiz band va bo'sh
bo'lim yashiriladi. Menyudan tashqari sahifalar (tafsilot, yaratish, tahrirlash, qaytarish) uchun
ham yo'l → ruxsat jadvali bor; ruxsatsiz ochilsa "Bu amal uchun ruxsat yo'q". Bosh sahifa ruxsati
bo'lmasa foydalanuvchi birinchi ruxsat etilgan bo'limga yo'naltiriladi. Sahifa ichidagi tugmalar
(chegirma, qadoq ochish, narx, to'lov, SMS, bekor qilish) ham ruxsat bo'yicha ko'rinadi.

## 5. Til

O'zbek lotin (asosiy) va kirill (FR-TIZ-08). Hamma matn `src/messages/uz-Latn.json` da;
`uz-Cyrl.json` transliteratsiya bilan yaratiladi (`npm run i18n:cyrl`) va commit qilinadi. Til
"Profil" sahifasida (`PATCH /me`) va kirish sahifasida almashtiriladi. Testlar: koddagi har bir
`t('...')` kaliti mavjudligi, ikki faylning kalitlari bir xilligi, transliteratsiya qoidalari.

## 6. Ekranlar (05-ekranlar.md)

| Kod | Ekran | Yo'l | Holat |
| --- | --- | --- | --- |
| S-01 | Kirish | `/login` | tayyor |
| S-02 | Parolni tiklash | `/password-reset` | tayyor |
| S-03 | PIN / barmoq izi | — | faqat mobil |
| S-10 | Bosh sahifa: bugungi savdo va foyda, pul qoldig'i, muddati o'tgan qarzlar, kam qoldiq, kurs + "eskirgan" belgisi, tezkor amallar | `/` | tayyor |
| S-11 | Xabarnomalar | `/notifications` | tayyor |
| S-20 | Savdolar ro'yxati | `/sales` | tayyor |
| S-21…S-25 | Tezkor savdo: tur, joy, mijoz, valyuta; qidiruv yoki kategoriya; to'liq/yarim qadoq (o'lcham tanlovi)/juft/dona; chegirma; har o'zgarishda preview; qadoq ochish tasdig'i; to'lovni usullarga bo'lish, qarz, muddat, avans | `/sales/new` | tayyor |
| S-26 | Chek | savdo, qaytarish, almashtirish va to'lov sahifalarida "Chek (PDF)", format 80/58 mm yoki A4 | PDF ochish; printer/Telegram yo'q |
| S-27 | Savdo tafsiloti (+ bekor qilish) | `/sales/[id]` | tayyor |
| S-28 | Qaytarish | `/sales/[id]/return` | tayyor |
| S-29 | Almashtirish | `/sales/[id]/exchange` | tayyor |
| S-30 | Qoldiq ro'yxati | `/stock` | tayyor |
| S-31 | Model qoldig'i: to'liq, ochiq qadoqlar, donalar, partiyalar | `/stock/[productId]?locationId=` | tayyor |
| S-32 | Kirim (+ yo'l haqi taklifi) | `/warehouse/purchase` | tayyor |
| S-33 | Ko'chirish | `/warehouse/transfer` | tayyor |
| S-34 | Qadoqni ochish | `/warehouse/pack-open` | tayyor |
| S-35 | Brak va yo'qotish | `/warehouse/write-off` | tayyor |
| S-36 | Joylar | `/warehouse/locations` | tayyor |
| S-37 | Hujjatlar jurnali, tafsilot, bekor qilish | `/documents`, `/documents/[id]` | tayyor |
| S-40 | Mijozlar ro'yxati | `/customers` | tayyor |
| S-41 | Mijoz kartochkasi: qarz/avans har valyutada, jami xarid, tarix lentasi | `/customers/[id]` | tayyor |
| S-42 | Mijoz qo'shish/tahrirlash | `/customers/new`, `/customers/[id]/edit` | tayyor |
| S-43 | To'lov qabul qilish | mijoz kartochkasida oyna | tayyor |
| S-44 | Qarz tuzatish | mijoz kartochkasida oyna + tasdiq | tayyor |
| S-45 | SMS yuborish | mijoz kartochkasida tasdiq | tayyor |
| S-50 | Yetkazib beruvchilar | `/suppliers` | tayyor |
| S-51 | Yetkazib beruvchi kartochkasi | `/suppliers/[id]` | tayyor |
| S-52 | Qo'shish/tahrirlash | `/suppliers/new`, `/suppliers/[id]/edit` | tayyor |
| S-53 | Yetkazib beruvchiga to'lov | kartochkada oyna | tayyor |
| S-54 | Yetkazib beruvchiga qaytarish | `/suppliers/[id]/return` | tayyor |
| S-55 | Xarajat (yo'l haqi) | `/warehouse/expense` | tayyor |
| S-60 | Modellar | `/catalog/products` | tayyor |
| S-61 | Model kartochkasi: ma'lumot, belgilar, narxlar, o'lchamlar, rasm | `/catalog/products/new`, `/catalog/products/[id]` | tayyor |
| S-62 | Kategoriyalar va belgilar | `/catalog/categories` | tayyor |
| S-63 | Brendlar | `/catalog/brands` | tayyor |
| S-64 | Qadoq konfiguratsiyalari | `/catalog/pack-configs` | tayyor |
| S-70 | Hisobotlar (9 ta, valyuta so'm/$, davr, joy, guruhlash) | `/reports` | tayyor |
| S-80 | Kompaniya: nom, telefon, manzil, logotip | `/settings/company` | tayyor |
| S-81 | Chek va printer | — | qilinmagan |
| S-82 | SMS shabloni (namuna bilan) | `/settings/sms` | tayyor |
| S-83 | Profil: ism, til, parol | `/settings/profile` | tayyor (PIN — faqat mobil) |
| S-90 | Import: yuklash, natija/xatolar, qo'llash, bekor qilish | `/import` | tayyor |
| S-91 | Audit jurnali | `/audit` | tayyor |

## 7. Backend shartnomasi (Sprint 3–6)

`types.ts`/`endpoints.ts` backend kodidan (`apps/api/src`, docs/sprint-3…5.md) olingan, `@assumed`
belgilari yo'q. Panel uchun muhim joylar:

| Endpoint | Shartnoma (qisqa) |
| --- | --- |
| `POST /sales/preview`, `POST /sales` | `{saleKind, locationId?, customerId?, currency, lines[{productId, mode, quantity?, size?, items?, discount?}], discount?, payments?, dueDate?, allowPackOpening?, note?}`. Yarim qadoq — **bitta** qator, `items[{size, quantity}]`, `quantity` yo'q. To'lovlar faqat savdo valyutasida. Preview: `{…summalar, saleDiscount, discountTotal, paid, advanceAvailable, advanceUsed, amountDue, debt, customerRequired, lines[{lineIndex, …, inStock, belowCost}], belowCostLines, packOpenings[{lineIndex, productId, mode, size, packs, requiresConfirmation, allowed}], shortages[], ok}` — `lineIndex` = savat indeksi; yarim qadoq ochilishi tasdiqsiz, juft sotuvida `requiresConfirmation`. Preview ham `PAYMENT_MISMATCH`, `DISCOUNT_FORBIDDEN` da 409 beradi. `POST /sales` → `SaleView` (`paid, advanceUsed, debt, saleDiscount, packOpenings[{id, number, status}], receipt`); qadoq ochish tasdiqlanmasa 409 `PACK_OPEN_REQUIRED` / `PACK_OPEN_FORBIDDEN` |
| `GET /sales`, `GET /sales/{id}` | filtr `from, to, saleKind, customerId, locationId, status`; qator `{…, customerName, profit?}`; tafsilot `SaleView` (bog'liq qaytarish/almashtirishlar — `GET /documents/{id}` dagi `relatedDocuments`) |
| `GET /documents/{id}` | `DocumentView` + `saleKind, dueDate, ledger[], relatedDocuments[{id, type, number, status}]`; qatorlarda `sourceLineId, isIncoming` |
| `POST /sale-returns`, `POST /exchanges` | qator `{sourceLineId, quantity, size?, defective?}` (brak — qoldiqqa qaytmaydi); qaytarish `+payments?, locationId?`; almashtirish `{saleId, returnLines, newLines (chegirmasiz), allowPackOpening?, locationId?, note?}`; ortiqcha qaytarish — 409 `RETURN_EXCEEDS_SALE` (`errors[]` qatorlar bilan) |
| `POST /purchase-returns` | `+payments?` (yetkazib beruvchi qaytargan pul) |
| `GET /customers`, `GET /customers/{id}` | `balances[{currency, debt, advance, overdueDebt, oldestDueDate}]`; kartochkada `totals[{currency, salesTotal, returnsTotal, profit?}]` (`profit` — `cost.view` bilan); `sort=name\|debt`. `POST/PATCH` qisqa shaklni qaytaradi — panel kartochkani qayta o'qiydi |
| `GET /customers/{id}/timeline`, `GET /suppliers/{id}/timeline` | barcha hujjatlar lentasi (naqd savdo ham, FR-MIJ-09): `{documentId, type, number, status, documentDate, currency, total, relatedDocId, reversalOfId, debtChange[], advanceChange[], payments[], note}`; `…/ledger` qatorlarida `documentStatus` |
| `GET /suppliers/{id}` | `+totals[{currency, purchasesTotal, returnsTotal, paymentsTotal}]` |
| `POST /customer-payments` | `{customerId, currency (qarz valyutasi), payments[{method, currency, amount}]}` — to'lov boshqa valyutada, hujjat kursi bilan |
| `POST /debt-adjustments` | `+dueDate?` (musbat tuzatish); sabab bo'lmasa 409 `NOTE_REQUIRED` |
| `GET /reports/{name}` | `currency` (standart UZS), `from, to, locationId, productId, groupBy (day\|week\|month), saleKind, overdueOnly, sort (volume\|profit), limit (1…100)`; javob `{name, currency, from, to, groupBy, columns, rows, totals}`. Har hisobot o'z filtrlarini oladi (`@multishop/shared/reports`) |
| `GET /notifications/unread-count`, `POST /notifications/read-all`, `POST /notifications/{id}/read` (204) | menyuda badge (60 s da yangilanadi); payload: OVERDUE_DEBT `{count, totals[], customers[]}`, LOW_STOCK `{count, items[]}`, RATE_STALE `{rateDate, rate}` |
| `GET /documents/{id}/receipt?format=58\|80\|a4&locale=` | SALE, SALE_RETURN, EXCHANGE, CUSTOMER_PAYMENT uchun PDF (boshqasi 400); format tanlovi brauzerda eslab qolinadi |
| `GET/PUT /settings/sms-template` | `{text, variables (qavssiz nomlar), isDefault, updatedAt, provider}`; `provider: log` — SMS ulanmagan |
| `POST /customers/{id}/sms`, `GET /customers/{id}/sms` | `{currency?}` → 201 `SmsMessage[]` (qarzli har valyuta uchun); tarix kartochkada |
| `GET /imports`, `GET /imports/template?format=xlsx\|csv&section=stock\|customers\|suppliers` | ro'yxat va shablonlar; yuklashda darhol tekshiriladi (`UPLOADED` ishlatilmaydi), xatolarda `sheet`; summary — bo'limlar bo'yicha |
| `GET /products/barcode/{code}` (Sprint 6) | skaner uchun aniq qidiruv (`catalog.view`): `{product, match: {code, unit: PACK\|UNIT, size}}`; kod noto'g'ri — 400, topilmadi — 404 (`lookupOrNull` → null); GTIN ko'rinishlari teng (UPC-A ↔ EAN-13 ↔ UPC-E). `GET /products?q=` va `GET /stock?q=` ham kodga aniq mos keladi |
| `POST /products`, `PATCH /products/{id}` — `barcodes` (Sprint 6) | `barcodes?: [{code, unit, size?}]` (≤ 100); PATCH da berilsa ro'yxat to'liq almashtiriladi, berilmasa o'zgarmaydi (panel faqat javobda `barcodes` bo'lsa yuboradi). `Product.barcodes[]`. Band kod — 409 `BARCODE_TAKEN` (`errors[{code, productId}]`), qoida xatosi — 400 `barcodes.{i}.code\|unit\|size`. Kod qoidasi — `@multishop/shared/barcode` (docs/sprint-6.md) |
| `POST /me/push-devices`, `DELETE /me/push-devices/{token}` (Sprint 6) | faqat mobil ilova: Expo push tokeni (upsert, 200) va o'chirish (204). Web panel ishlatmaydi |
| Fayllar | tovar rasmi `GET /files/{id}` (token) → `/api/bff/files/{id}`; logotip — imzolangan `logoUrl` (`PUBLIC_API_URL` bo'lmasa nisbiy `/api/v1/files/{id}/content?exp&sig`) → `/api/bff/files/{id}/content?…` (`lib/api/files.ts`); BFF so'rov satrini o'zgartirmaydi, cookie bo'lmasa ham ishlaydi |

Xato kodlari (`apps/api/src/common/errors/error-codes.ts`) hammasi `messages/uz-*.json` da
(`errors.*`); `errors[]` bor kodlar (STOCK_INSUFFICIENT, RETURN_EXCEEDS_SALE, PACK_OPEN_*,
OVERPAYMENT, HAS_DEPENDENT_DOCUMENTS, HALF_PACK_INVALID, PRICE_MISMATCH, VALIDATION) uchun
tafsilot satrlari chiqadi (`@multishop/shared/problem`).

## 8. Qarorlar

- **Preview:** savat har o'zgarganda 250 ms kechikish bilan `POST /sales/preview`; oldingi natija
  yangisi kelguncha ko'rinib turadi, eski so'rov bekor qilinadi. Narx, chegirma, avans, qarz faqat
  serverdan — mijoz faqat to'lov taqsimotini tekshiradi (to'lovlar + avans + qarz = jami, ortiqcha
  to'lov yo'q, qarz yoki ulgurji savdoda mijoz majburiy). Preview yangilanayotganda tasdiqlash
  tugmasi o'chiq.
- **Qadoq ochish:** preview `packOpenings` ro'yxati ko'rsatiladi; yarim qadoq ochilishi
  ma'lumot uchun, juft sotuvi (`requiresConfirmation`) uchun "Qadoqlarni ochishni tasdiqlayman"
  belgisi (`allowPackOpening`) chiqadi (`pack.open` bo'lmasa — taqiq xabari); savat o'zgarsa
  tasdiq qayta so'raladi. Preview `ok: false` bo'lsa tasdiqlash o'chiq.
- **Kirim:** qadoqli tovar — to'liq qadoq va qadoq narxi (tarkib standartdan farq qilsa `packItems`),
  donali — o'lcham va dona narxi; to'lov hujjat valyutasida, qolgani yetkazib beruvchiga qarz.
- **Mijoz va yetkazib beruvchi tarixi** — `…/timeline` (naqd savdo ham ko'rinadi); mijozda SMS tarixi.
- **Qaytarishda brak** belgisi faqat `writeoff.create` bilan.
- **Model kartochkasi** `catalog.view` bilan faqat o'qish uchun ochiladi, tahrir `catalog.manage`,
  narxlar `price.manage` bilan.
- Hujjat yaratilgandan keyin TanStack keshi to'liq yangilanadi (qoldiq, qarz, ro'yxatlar).

## 9. Qolgan ishlar

- S-81 chek va termo-printer sozlamalari, chekni Telegram orqali ulashish (S-26) — Sprint 6 da ham
  qilinmadi (ochiq ish).
- Hisobotlarni Excel'ga eksport; hisobot ustunlarini maxsus ko'rinishda chiqarish (hozir umumiy jadval).
- Xabarnomalar real vaqtda (hozir badge 60 s da so'raladi).
- Brauzer E2E testlari (Playwright); hozircha BFF darajasidagi smoke (§10).
- `npm audit`: Next.js 15 ichidagi `postcss` bo'yicha ogohlantirish — tuzatish Next 16 da; 15.x talab
  qilingani uchun qoldirildi.

## 10. Lokal smoke (`apps/web/scripts/smoke.mjs`)

BFF orqali to'liq oqim: login → refresh → joy (bo'lmasa yaratiladi) → kategoriya → qadoq
konfiguratsiyasi → qadoqli tovar → narxlar → tovar rasmi (`/api/bff/files/{id}`) → yetkazib beruvchi,
mijoz → kirim → savdo preview + savdo (to'liq + yarim qadoq, chegirma, qisman to'lov) → juft
sotuvi (`PACK_OPEN_REQUIRED` → `allowPackOpening`) → mijoz kartochkasi/lenta → UZS qarzga USD
to'lov → qaytarish (+ `RETURN_EXCEEDS_SALE`) → savdolar filtri → `reports/sales` → dashboard →
eslatmalar soni → chek PDF (80/58/A4, kirill; kirim uchun 400) → logotipning imzolangan havolasi
(cookie siz) → import shablonlari → logout (keyin `me` → 401).

Faqat lokal xizmatlarga (`WEB_URL` faqat localhost). Masalan:

```bash
createdb -h localhost -U multishop multishop_dev          # vaqtinchalik baza
export DATABASE_URL=… SEED_COMPANY_NAME=… SEED_OWNER_PHONE=… SEED_OWNER_PASSWORD=… SEED_OWNER_NAME=…
npm run db:deploy -w apps/api && npm run db:seed -w apps/api
# internet bo'lmasa CBU kursi olinmaydi — USD qadami uchun kurs qatorini qo'lda kiriting:
psql … -c "insert into \"ExchangeRate\" (date, currency, rate) values (current_date - 1, 'USD', 12800)"
npm run build -w apps/api && PORT=3100 DATABASE_URL=… JWT_ACCESS_SECRET=… node apps/api/dist/main.js
cd apps/web && API_URL=http://localhost:3100 npx next build && API_URL=http://localhost:3100 npx next start -p 3001
SMOKE_PHONE=<seed telefon> SMOKE_PASSWORD=<seed parol> npm run smoke -w apps/web
```

Har ishga tushishda yangi nomli yozuvlar yaratadi; tugagach vaqtinchalik bazani o'chiring.

> 2026-12-15: framework'siz kod (API turlari, pul, format, xatolar, idempotency, savat, hisobot
> so'rovi, transliteratsiya) `packages/shared` (`@multishop/shared`) ga ko'chirildi — mobil ilova
> (docs/mobile.md) ham shu paketdan foydalanadi. Web xatti-harakati o'zgarmadi.

## 11. Ranglar (egasi tanlagan, 15-dekabr)

Yo'nalish: zamonaviy oq fon + binafsha urg'u (`#7C3AED`), burchak radiusi 10 px, shrift Inter.
Sahifa tuzilishi va joylashuvi o'zgarmadi — faqat ranglar, radius va shrift tokenlarga o'tkazildi.

- **Qayerda:** `apps/web/src/app/globals.css`, `:root` bloki (`--primary`, `--primary-hover`,
  `--primary-active`, `--primary-soft`, `--primary-border`, `--bg`, `--card`, `--border`, `--text`,
  `--text-2`, `--text-3`, `--success(-bg)`, `--warning(-bg)`, `--danger(-bg)`, `--radius`). Rangni
  o'zgartirish uchun faqat shu qiymatni almashtiring — butun panel yangilanadi.
- **Tailwind nomlari** (`@theme inline` orqali): `bg-primary`, `hover:bg-primary-hover`,
  `bg-primary-soft` (faol menyu bandi), `border-primary-border`, `bg-bg`, `bg-card`, `border-line`,
  `divide-line`, `text-text`, `text-text-2`, `text-text-3`, `bg-success-bg text-success`,
  `bg-warning-bg text-warning`, `bg-danger-bg text-danger`, `text-on-primary`, `rounded-theme`.
  Kodda `slate-*`, `indigo-*`, `red-*` kabi to'g'ridan-to'g'ri Tailwind ranglari ishlatilmaydi —
  `src/lib/theme.test.ts` buni tekshiradi.
- **Holat belgilari:** `Badge`/`Alert` ohanglari — `neutral`, `primary`, `success` (to'langan, o'tkazilgan),
  `warning` (nasiya, diqqat), `danger` (qarz, bekor qilingan, xato). Holat → ohang moslamasi bitta
  joyda: `src/lib/status-tone.ts` (hujjat, import, SMS holatlari).
- **Mobil bilan moslik:** xuddi shu qiymatlar `packages/shared/src/theme.ts` da (mobil ilova undan
  oladi). Rangni o'zgartirsangiz ikkala faylni ham yangilang — `theme.test.ts` farq bo'lsa yiqiladi.
- **Shrift:** Inter `next/font/google` bilan (`src/app/layout.tsx`) — `next build` paytida Google
  Fonts'dan bir marta yuklab olinib, saytning o'zi bilan beriladi (foydalanuvchi brauzeri Google'ga
  murojaat qilmaydi). Build muhitida internet bo'lmasa build yiqiladi; unda `layout.tsx` dagi
  `Inter(...)` ni olib tashlang — `--font-body` o'zi `Inter, ui-sans-serif, system-ui` ga tushadi.
