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
| Pul | decimal.js (`lib/money.ts`) — JS `number` bilan hisob yo'q |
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

- **Bitta joy:** barcha turlar `src/lib/api/types.ts`, barcha endpointlar `src/lib/api/endpoints.ts`.
  Backend tayyor bo'lgach faqat shu ikki fayl moslashtiriladi.
- **Xatolar:** RFC 9457 `application/problem+json` → `ApiProblem` (`lib/api/problem.ts`).
  Xabar `errors.<CODE>` kalitidan olinadi (06-spetsifikatsiyadagi biznes kodlarining hammasi tarjima
  qilingan); `STOCK_INSUFFICIENT` qatorlari ("Model · o'lcham: kerak N, bor M"), `VALIDATION`
  maydonlari, `TRANSFER_FORM_INVALID` qator raqamlari tafsilot sifatida chiqadi. Tarmoq xatosida
  "Qayta yuborish" tugmasi.
- **PHONE_DUPLICATE_WARNING (409):** mijoz va yetkazib beruvchi formalarida "Baribir saqlash" oynasi;
  tasdiqlansa xuddi shu ma'lumot `confirmDuplicate: true` bilan qayta yuboriladi
  (`components/duplicate.tsx`).
- **Idempotency-Key:** hujjat yaratuvchi har bir so'rovga (kirim, ko'chirish, savdo, to'lov, import va
  h.k.). Ma'lumot o'zgarmasa "Qayta yuborish" o'sha kalitni ishlatadi, muvaffaqiyatdan keyin yangisi
  (`lib/idempotency.ts`, `lib/use-submit.ts`).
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
| S-26 | Chek | savdo va hujjat sahifalarida "Chek (PDF)" | PDF ochish; printer/Telegram yo'q |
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

## 7. Taxmin qilingan endpointlar

Sprint 1–2 endpointlari (auth, me, kategoriya/belgi/brend/qadoq/model/narx, joylar, kurs, qoldiq,
kirim, qadoq ochish, ko'chirish, brak, xarajat, yetkazib beruvchilar, hujjatlar) backend kodidan
olingan. Quyidagilar hali yozilmagan (Sprint 3–5) yoki shakli hujjatda aniq emas — `types.ts` da
`@assumed` bilan belgilangan:

| Endpoint | Taxmin |
| --- | --- |
| `PUT /products/{id}/image` | multipart, maydon nomi `file`; javob — yangilangan `Product` |
| `GET /documents/{id}/receipt` | `application/pdf` qaytaradi |
| `GET /dashboard` | `{date, salesToday[{currency,total,count}], profitToday?[{currency,amount}], cashBalances[{method,currency,amount}], overdueDebts{count, totals[{currency,amount}]}, lowStockCount, rate}` |
| `GET /notifications`, `POST /notifications/{id}/read` | sahifa `{items,nextCursor}`; qator `{id, type: OVERDUE_DEBT\|LOW_STOCK\|RATE_STALE, payload, readAt, createdAt}` |
| `POST /sales/preview` | so'rov `POST /sales` bilan bir xil; javob `{currency, rate, subtotal, discountTotal, total, lines[{lineIndex, productId, mode, size, quantity, listPrice, unitPrice, discountAmount, amount, belowCost}], advanceAvailable, advanceUsed, paid, debt, belowCost, packOpenings[{productId, count, sizes?}], shortages[{lineIndex, productId, size, requested, available}]}` |
| `POST /sales` | `{saleKind, locationId, customerId?, currency, lines[{productId, mode, quantity, size?, lineGroup?, discountAmount?}], discountTotal?, payments[{method, currency, amount}], dueDate?, note?, confirmPackOpen?}`; yarim qadoq — har o'lcham alohida qator, bir xil `lineGroup`; javob `DocumentView` |
| `GET /sales`, `GET /sales/{id}` | `DocumentSummary` + `saleKind, locationId`; filtr `from, to, customerId, saleKind`; tafsilot — `DocumentView` (+ `saleKind`, `dueDate`) |
| `POST /sale-returns` | `{saleId, lines[{sourceLineId, quantity, size?}], payments?, note?}` |
| `POST /exchanges` | `{saleId, returnLines[{sourceLineId, quantity, size?}], newLines[SaleLine], note?}` |
| `GET /customers`, `GET /customers/{id}` | `{id, name, phone, type, note, smsMode, defaultDueDays, isActive, createdAt, balances[{currency, debt, advance, overdueDebt?}]}`; tafsilotda `totals[{currency, salesTotal, profit?}]`; filtr `q, type, sort=name\|debt` |
| `POST /customers`, `PATCH /customers/{id}` | `{name, phone?, type, note?, smsMode?, defaultDueDays?, isActive?, confirmDuplicate?}` |
| `GET /customers/{id}/ledger` | sahifa; qator `{id, documentId, documentType, documentNumber, kind: DEBT\|ADVANCE, currency, amount (ishorali), dueDate, paidCurrency, paidAmount, conversionRate, createdAt}` |
| `POST /customer-payments` | `{customerId, currency (qaysi qarz), payments[{method, currency, amount}], note?}` — to'lov valyutasi boshqa bo'lishi mumkin |
| `POST /debt-adjustments` | `{customerId, currency, amount (ishorali), note}` |
| `POST /customers/{id}/sms` | bo'sh tana, matn serverda shablondan |
| `POST /supplier-payments` | `{supplierId, currency, payments[{method, currency, amount}], note?}` |
| `POST /purchase-returns` | `{supplierId, locationId, relatedDocId?, lines[{productId, mode, quantity, size?}], note?}` |
| `GET /reports/{name}` | `?currency&from&to&locationId&groupBy&saleKind`; javob `{name, currency, from, to, columns[{key, title, type: text\|number\|money\|date\|currency}], rows[], totals?}` (umumiy jadval) |
| `GET/PATCH /company`, `PUT /company/logo` | `{id, name, phone, address, logoFileId, logoUrl?}`; logo — multipart `file` |
| `GET/PUT /settings/sms-template` | `{text, variables?, updatedAt?}`; PUT tanasi `{text}` |
| `POST /imports`, `GET /imports/{id}`, `POST /imports/{id}/apply`, `POST /imports/{id}/rollback` | multipart `file`; javob `{id, status: UPLOADED\|VALIDATED\|APPLIED\|ROLLED_BACK\|FAILED, summary{rows, products, totalUnits}, errors[{row, field, message}], preview?[], openingDocumentId, createdAt}` |
| `GET /audit-logs` | sahifa; filtr `from, to, action, entityType`; qator `{id, userId, userName?, action, entityType, entityId, payload, createdAt}` |

## 8. Qarorlar

- **Preview:** savat har o'zgarganda 250 ms kechikish bilan `POST /sales/preview`; oldingi natija
  yangisi kelguncha ko'rinib turadi, eski so'rov bekor qilinadi. Narx, chegirma, avans, qarz faqat
  serverdan — mijoz faqat to'lov taqsimotini tekshiradi (to'lovlar + avans + qarz = jami, ortiqcha
  to'lov yo'q, qarz yoki ulgurji savdoda mijoz majburiy). Preview yangilanayotganda tasdiqlash
  tugmasi o'chiq.
- **Qadoq ochish:** preview `packOpenings` qaytarsa ro'yxat va "Qadoqlarni ochishni tasdiqlayman"
  belgisi chiqadi (`pack.open` bo'lmasa — taqiq xabari); savat o'zgarsa tasdiq qayta so'raladi.
- **Kirim:** qadoqli tovar — to'liq qadoq va qadoq narxi (tarkib standartdan farq qilsa `packItems`),
  donali — o'lcham va dona narxi; to'lov hujjat valyutasida, qolgani yetkazib beruvchiga qarz.
- **Yetkazib beruvchi tarixi** alohida ledger endpointisiz, mavjud `GET /documents?supplierId=` bilan.
- **Model kartochkasi** `catalog.view` bilan faqat o'qish uchun ochiladi, tahrir `catalog.manage`,
  narxlar `price.manage` bilan.
- Hujjat yaratilgandan keyin TanStack keshi to'liq yangilanadi (qoldiq, qarz, ro'yxatlar).

## 9. Qolgan ishlar

- S-81 chek va termo-printer sozlamalari, chekni Telegram orqali ulashish (S-26).
- Sprint 3–5 backend tayyor bo'lgach `types.ts`/`endpoints.ts` dagi `@assumed` shakllarni tekshirish.
- Hisobotlarni Excel'ga eksport; hisobot ustunlarini maxsus ko'rinishda chiqarish (hozir umumiy jadval).
- Xabarnomalar soni menyu yonida (badge) va real vaqt yangilanishi.
- E2E testlar (Playwright) backend bilan.
- `npm audit`: Next.js 15 ichidagi `postcss` bo'yicha ogohlantirish — tuzatish Next 16 da; 15.x talab
  qilingani uchun qoldirildi.
