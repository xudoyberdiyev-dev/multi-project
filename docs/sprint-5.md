# Bosqich 3, Sprint 5 — hisobotlar, bosh sahifa, eslatmalar, SMS, chek PDF, fayllar, import, audit

Manbalar: FRD (FR-HIS-05..13, FR-HIS-15, FR-HIS-16, FR-MIJ-10, FR-SAV-12, FR-TIZ-02, FR-TIZ-04,
FR-TIZ-06, FR-TIZ-07, FR-TIZ-09, FR-KAT-06, NFR-08), ADR-009 (SMS), ADR-018 (fayllar va zaxira),
ADR-019, ekranlar S-10, S-11, S-26, S-70, S-80..S-83, S-90, S-91.
FR-HIS-14 (Excel eksport) va FR-MIJ-11 (akt-sverka) tasdiqlanmagan takliflar, shuning uchun qilinmadi.

**Sxema o'zgarishi:** bitta additiv migratsiya `20261214120000_password_reset_code`. Unda yangi
`PasswordResetCode` jadvali bor (parolni tiklash kodi, FR-TIZ-02). Mavjud model va maydonlar
o'zgarmadi. Sabab: Sprint 1 dagi xotiradagi kod ombori server qayta ishga tushganda yoki ikkinchi
instansda ishlamaydi. Mos keladigan mavjud model yo'q edi. `IdempotencyRecord` ga qo'shish uning
ma'nosini buzardi.

## Arxitektura

| Modul | Vazifa |
| --- | --- |
| `reports` | 9 hisobot, umumiy `{columns, rows, totals}` shakli. Hamma yig'indi SQL'da (`$queryRaw`, `GROUP BY`), valyuta o'girish ham SQL'da (har hujjat o'z kursida) |
| `dashboard` | S-10 ko'rsatkichlari. Hisobotlar bilan bir xil qoidalar |
| `notifications` | Ilova ichidagi eslatmalar, kunlik ish (08:00 Toshkent), takrorsiz |
| `sms` | `SmsSender` abstraksiyasi (`EskizSmsSender`, `LoggingSmsSender`), SMS shabloni, qo'lda va avtomatik qarz SMS'i (10:00 Toshkent), `SmsMessage` holati |
| `files` | `FileStorage` (S3-mos yoki lokal disk), `FileObject`, rasm tekshiruvi, imzolangan havolalar, tovar rasmi |
| `company` | Kompaniya sozlamalari va logotip |
| `receipts` | Chek (58/80 mm) va A4 nakladnoy PDF (pdfkit + DejaVu Sans) |
| `imports` | Excel/CSV shablon, tekshirish, oldindan ko'rish, `OPENING_BALANCE` hujjati bilan qo'llash, teskari hujjat bilan bekor qilish |
| `audit-logs` | Audit jurnali ro'yxati, filtrlar va kursor |
| `documents/debt.queries` | Mijoz qarzi va muddati o'tgan qismi bo'yicha umumiy SQL (hisobot, bosh sahifa, eslatma, SMS bitta manbadan) |
| `auth` | Tiklash kodi bazada (`PrismaResetCodeStore`), SMS yuboruvchi `SmsCoreModule` dan |

Rejalashtirilgan ishlar (`@nestjs/schedule`, Sprint 2 dan) test muhitida ishga tushmaydi. Bir nechta
instans bo'lsa ham takror bo'lmaydi: Postgres advisory qulfi va "bugun allaqachon yaratilganmi"
tekshiruvi bilan.

## Endpointlar

| Metod | Yo'l | Ruxsat | So'rov / javob |
| --- | --- | --- | --- |
| GET | /reports/{name} | report.view | `currency (UZS\|USD, standart UZS), from, to (YYYY-MM-DD), locationId, productId, groupBy (day\|week\|month), saleKind, overdueOnly (true\|false), sort (volume\|profit), limit (1..100)` → `{name, currency, from, to, groupBy, columns[{key,title,type}], rows[], totals}` |
| GET | /dashboard | dashboard.view | `{date, salesToday[], profitToday?*, cashBalances[], overdueDebts{count,totals[]}, lowStockCount, rate}` |
| GET | /notifications | notification.view | `cursor, limit, unreadOnly` → `Page<{id, type, payload, readAt, createdAt}>` |
| GET | /notifications/unread-count | notification.view | `{count}` (yangi) |
| POST | /notifications/{id}/read | notification.view | 204 |
| POST | /notifications/read-all | notification.view | 200 `{updated}` (yangi) |
| GET | /settings/sms-template | settings.manage | `{text, variables[], isDefault, updatedAt, provider}` |
| PUT | /settings/sms-template | settings.manage | `{text}` (1..500 belgi) → yuqoridagi shakl |
| POST | /customers/{id}/sms | sms.send | `{currency?}` → 201 `SmsMessage[]` (qarzi bor har valyuta uchun bitta) |
| GET | /customers/{id}/sms | customer.view | `cursor, limit` → `Page<SmsMessage>` (yangi) |
| PUT | /products/{id}/image | catalog.manage | multipart `file` → mahsulot (`imageFileId` bilan) |
| GET | /company | kirgan | `{id, name, phone, address, logoFileId, logoUrl}` |
| PATCH | /company | settings.manage | `{name?, phone?, address?}` |
| PUT | /company/logo | settings.manage | multipart `file` → Company |
| GET | /files/{id} | kirgan (o'z kompaniyasi) | fayl baytlari (`image/png` va h.k.) (yangi) |
| GET | /files/{id}/content?exp&sig | ommaviy, imzo bilan | `logoUrl` uchun (`<img src>`) (yangi) |
| GET | /documents/{id}/receipt | sale.view | `format (58\|80\|a4, standart 80), locale (UZ_LATN\|UZ_CYRL, standart — foydalanuvchi tili)` → `application/pdf` |
| GET | /imports/template | import.run | `format (xlsx\|csv), section (stock\|customers\|suppliers, faqat CSV)` → fayl (yangi) |
| GET | /imports | import.run | `cursor, limit` → `Page<ImportJob>` (yangi) |
| POST | /imports | import.run | multipart `file` (xlsx yoki CSV, ≤ 10 MB) → 201 ImportJob (`VALIDATED` yoki `FAILED`) |
| GET | /imports/{id} | import.run | ImportJob |
| POST | /imports/{id}/apply | import.run | `Idempotency-Key*` → 201 ImportJob (`APPLIED`, `openingDocumentId`) |
| POST | /imports/{id}/rollback | import.run | `Idempotency-Key*` → 201 ImportJob (`ROLLED_BACK`) |
| GET | /audit-logs | audit.view | `cursor, limit, from, to, action` (aniq yoki `document.` kabi prefiks), `entityType, entityId, userId` → `Page<{id, userId, userName, action, entityType, entityId, payload, createdAt}>` |

`*` — faqat `cost.view` bilan. Yangi hujjat prefiksi: **BQ** — boshlang'ich qoldiq (`OPENING_BALANCE`).

**ImportJob:** `{id, status, summary, errors[{sheet, row, field, message}], preview[], openingDocumentId,
sourceFileId, createdAt}`. `summary`: `rows, stockRows, customerRows, supplierRows, products, locations,
totalUnits, fullPacks, newCustomers, newSuppliers` va valyuta bo'yicha `stockValue, customerDebt,
customerAdvance, supplierDebt`. `preview` — 50 tagacha qator, hammasida bir xil kalitlar
(`Bo'lim, Qator, Nomi, Tafsilot, Miqdor, Summa, Valyuta`).

**SmsMessage:** `{id, customerId, phone, text, status (QUEUED|SENT|FAILED), providerMessageId, error,
isAuto, createdAt, sentAt}`.

## Hisobotlar (FR-HIS-05..13)

Umumiy qoidalar:

- **Davr** Toshkent kuni bo'yicha (`from` 00:00 dan `to` keyingi kun 00:00 gacha). Standart: joriy oy
  boshidan bugungacha. "Holat" hisobotlarida (`stock`, `debtors`, `supplier-debts`, `cash`) `from/to`
  berilmasa, javobda `null` va hozirgi holat ko'rsatiladi.
- **Valyuta** (FR-HIS-05/04): har hujjat **o'z saqlangan kursi** bilan o'giriladi (2 xona, hujjat
  darajasida yaxlitlanib keyin yig'iladi). Qarz hisobotlari o'girilmaydi: `currency` qaysi valyutadagi
  qarz ko'rsatilishini tanlaydi.
- **Bekor qilingan** hujjatlar va ularning teskari hujjatlari savdo, foyda va xarajat hisobotlariga
  kirmaydi. Kassa va harakat hisobotlariga kiradi, chunki pul va tovar haqiqatan qaytgan.
- **Tannarx va foyda** ustunlari `cost.view` bo'lmasa `columns`, `rows` va `totals` dan olib tashlanadi.
  Brak (tannarxda) ham xarajat hisobotidan tushiriladi.
- Ustun nomlari foydalanuvchi tilida (`UZ_CYRL` bo'lsa kirillga o'giriladi). `totals` birinchi matn
  ustunida "Jami".
- Pul — satr (`"164000.00"`), son — son, sana — `YYYY-MM-DD`.

| Hisobot | Filtrlar | Ustunlar (standart tanlov) | Moslashuv qoidasi (testda tekshiriladi) |
| --- | --- | --- | --- |
| `sales` | davr, joy, savdo turi, groupBy (standart kun) | davr, savdolar soni, qaytarishlar soni, chegirmagacha, chegirma, savdo, qaytarish, sof savdo, tannarx*, foyda* | sof savdo = Σ SALE.total − Σ SALE_RETURN.total; tannarx = savdo + almashtirish farqi − qaytarish |
| `stock` | joy, tovar | joy, artikul, nomi, rang, holat (to'liq qadoq / ochiq qadoq / dona), o'lcham, miqdor, juft/dona, tannarx summasi* | har qator miqdori = shu joy × tovar × holat × o'lcham bo'yicha Σ StockMovement.quantity |
| `movements` | davr, joy, tovar | artikul, nomi, rang, boshlang'ich, kirim, yetkazib beruvchiga qaytarish, sotuv, mijozdan qaytarish, ko'chirib keltirildi, ko'chirib ketildi, brak va yo'qotish, boshqa, yakuniy (juft/dona) | yakuniy = boshlang'ich + kirim − ... + boshqa = qoldiq hisobotidagi juft/dona |
| `product-profit` | davr, joy, savdo turi, tovar | artikul, nomi, rang, sotilgan juft/dona, sotuv summasi, tannarx*, foyda* | Σ sotuv summasi = savdo hisobotidagi sof savdo; Σ tannarx = savdo tannarxi |
| `debtors` | valyuta, `overdueOnly` | mijoz, telefon, turi, qarz, muddati o'tgan, eng eski muddat | Σ qarz = Σ CustomerBalance.debt |
| `top-customers` | davr, joy, savdo turi, `sort`, `limit` (standart 20) | o'rin, mijoz, telefon, savdolar soni, savdo, qaytarish, sof savdo, foyda* | — |
| `supplier-debts` | valyuta | yetkazib beruvchi, telefon, qarzimiz, oxirgi kirim | Σ = Σ SupplierBalance.debt |
| `cash` | davr, valyuta | to'lov usuli (Naqd, Karta, Click/Payme — doim uchalasi), boshlang'ich, kirim, chiqim, qoldiq | qoldiq = Σ Payment.amount (usul va valyuta bo'yicha) = bosh sahifadagi `cashBalances` |
| `expenses` | davr, joy (faqat brakka), groupBy (standart oy) | davr, turi (Yo'l haqi, Tovarga oid boshqa xarajat, Brak, Yo'qotish, Boshqa hisobdan chiqarish), hujjatlar soni, summa | xarajat — hujjat summasi; brak — tannarx* |

Indekslar qo'shilmadi. Mavjud `Document(companyId, type, documentDate)`, `StockMovement(companyId,
productId, createdAt)` va `Payment` indekslari MVP hajmi uchun yetarli. Kerak bo'lsa keyin additiv
qo'shiladi.

## Bosh sahifa (S-10)

- `salesToday` — bugungi **sof** savdo (savdo − qaytarish) har valyutada alohida (o'girilmaydi), `count` —
  savdolar soni. `profitToday` — faqat `cost.view` bilan.
- `cashBalances` — 3 usul × 2 valyuta, barcha vaqt uchun Σ Payment.amount (kassa hisoboti bilan bir xil).
- `overdueDebts` — muddati o'tgan qarzi bor mijozlar soni va valyuta bo'yicha summa.
- `lowStockCount` — tovar × joy juftliklari, qoldiq `minStock` dan kam (FR-OMB-12, ombor ro'yxatidagi
  `isLow` bilan bir xil ta'rif).
- `rate` — oxirgi CBU kursi va `isStale` (FR-HIS-02). Kurs umuman bo'lmasa — `null`.

## Eslatmalar (FR-HIS-15)

Kunlik ish 08:00 da (Toshkent) har kompaniya uchun **har tur bo'yicha bitta yig'ma** eslatma yaratadi:

- `OVERDUE_DEBT` — `{date, count, totals[{currency, amount}], customers[]}` (10 tagacha).
- `LOW_STOCK` — `{date, count, items[]}` (20 tagacha).
- `RATE_STALE` — `{date, rateDate, rate}` (bugungi kurs yo'q bo'lsa).

Takrorlanmaydi: kompaniya × tur × kun uchun bitta yozuv (`payload.date`). Ish ikki marta yoki ikki
instansda ishlasa ham yangi yozuv yaratilmaydi. Hech narsa bo'lmasa eslatma yaratilmaydi.

## SMS (FR-HIS-16, FR-MIJ-10, FR-TIZ-02)

- `SmsSender` interfeysi: `EskizSmsSender` (Eskiz.uz, faqat env bilan sozlanadi) va `LoggingSmsSender`
  (env bo'lmasa standart; matn log'ga yozilmaydi). Testlarda har doim log yuboruvchisi, Eskiz HTTP
  so'rovlari mock bilan tekshiriladi. Tarmoqqa so'rov yuborilmaydi.
- Eskiz: `POST /auth/login` → token (xotirada), `POST /message/sms/send`. 401 bo'lsa bir marta qayta
  kiriladi. Telefon `998XXXXXXXXX` formatiga keltiriladi, O'zbekiston raqami bo'lmasa yuborilmaydi.
- Shablon o'zgaruvchilari: `{name}`, `{debt}`, `{currency}`, `{dueDate}`, `{company}`. Noma'lum
  o'zgaruvchi — 409 `TEMPLATE_INVALID`. Summa `1 250 000` ko'rinishida, sana `05.01.2026`, valyuta
  `so'm` yoki `USD`.
- Qo'lda (`POST /customers/{id}/sms`): qarzi bor har valyuta uchun bitta SMS. Avval `QUEUED` holatda
  audit bilan saqlanadi, keyin provayder javobiga qarab `SENT` yoki `FAILED` bo'ladi. Provayder rad etsa
  502 `SMS_SEND_FAILED`, lekin xabar `FAILED` holatida saqlanib qoladi.
- Avtomatik (`smsMode = AUTO`): har kuni 10:00 da. Muddati o'tgan kuni, ya'ni muddat oxirgi 3 kun
  ichida o'tgan va yopilmagan qarz uchun mijozga bitta SMS yuboriladi (server to'xtab qolsa, keyingi
  kunlarda yetkaziladi). Shu muddatdan beri avtomatik SMS ketgan bo'lsa takrorlanmaydi. Matnda —
  muddati o'tgan qarzning eng eski muddati.
- Parolni tiklash kodi endi bazada (`PasswordResetCode`): faqat SHA-256 xeshi, 5 daqiqa, 5 urinish,
  urinishlar atomar sanaladi. Bir nechta instansda va qayta ishga tushganda ishlaydi.

## Chek va nakladnoy PDF (FR-SAV-12, S-26)

- `GET /documents/{id}/receipt?format=58|80|a4`. Hujjatlar: savdo, mijozdan qaytarish, almashtirish,
  mijozdan to'lov. Boshqa tur — 400.
- Mazmuni: kompaniya nomi, logotip (PNG/JPEG), telefon, manzil, hujjat raqami va sanasi (Toshkent vaqti),
  joy, mijoz, qatorlar (miqdor, birlik, narx, chegirma, summa), jami, chegirma, to'lovlar, nasiya va
  mijozning **shu hujjatdan keyingi** qarzi yoki avansi (Sprint 3 qoidasi bilan bir xil). Bekor
  qilingan hujjatda "BEKOR QILINGAN" belgisi.
- 58/80 mm — lenta: uzunligi mazmunga qarab hisoblanadi (bitta sahifa). A4 — nakladnoy: jadval,
  sahifalarga bo'linadi, "Topshirdi/Qabul qildi" imzo joylari.
- Shrift: **DejaVu Sans 2.37** (`apps/api/assets/fonts`, Bitstream Vera / DejaVu litsenziyasi —
  `assets/fonts/LICENSE.txt`, erkin tarqatiladi). Lotin va kirill harflari (ў, қ, ғ, ҳ ham) bor.
- PDF har so'rovda yaratiladi va saqlanmaydi.

## Fayllar (FR-TIZ-04, FR-KAT-06)

- `STORAGE_DRIVER=s3`: S3-mos bucket (Railway bucket, AWS S3, MinIO). Aks holda lokal disk
  (`STORAGE_LOCAL_DIR`, standart `./storage`). Production'da lokal disk ogohlantirish bilan ishlaydi.
- Kalit: `companyId/kind/fileId.ext`, xavfsiz belgilar bilan (yo'l chiqib ketmaydi). Har fayl —
  `FileObject` yozuvi.
- Rasm: faqat PNG, JPEG, WebP. Tur fayl baytlaridan aniqlanadi, brauzer yuborgan `Content-Type`
  hisobga olinmaydi. Hajmi ≤ 5 MB, katta bo'lsa 409 `FILE_TOO_LARGE`. Fayl yo'q yoki rasm emas — 400.
  Rasm almashtirilsa eski fayl o'chiriladi.
- O'qish: `GET /files/{id}` (token bilan, o'z kompaniyasi). `logoUrl` — imzolangan havola
  (HMAC-SHA256, 1–2 soat), `<img src>` uchun token kerak emas. `PUBLIC_API_URL` berilsa — to'liq URL.

## Import (FR-TIZ-09)

Eski dastur formati noma'lum, shuning uchun rejadagi zaxira yo'l — Excel/CSV shablon.

- Shablon: xlsx (uchta varaq — **Qoldiq**, **Mijozlar**, **Yetkazib beruvchilar** — va **Yo'riqnoma**)
  yoki bitta bo'lim uchun CSV (`,` yoki `;`, UTF-8). Ustunlar sarlavha bo'yicha topiladi (tartib muhim
  emas, inglizcha muqobil nomlar ham bor).
  - Qoldiq: `Joy, Artikul, Rang, Shakl (QADOQ|OCHIQ|DONA), O'lcham, Miqdor, Tannarx, Valyuta`.
    QADOQ — qadoqlar soni va bitta qadoq tannarxi; OCHIQ — ochiq qadoqdagi juftlar; DONA — dona tovar.
  - Mijozlar: `Ism, Telefon, Turi (Ulgurji|Chakana), Valyuta, Qarz, Avans, Muddat`.
  - Yetkazib beruvchilar: `Nomi, Telefon, Valyuta, Qarz`.
- Tekshiruv: joy, tovar va o'lcham tizimda bo'lishi kerak (import katalog yaratmaydi). Shakl tovar
  turiga mos bo'lishi kerak. Miqdor musbat butun son, summa manfiy bo'lmaydi, telefon va sana formati
  tekshiriladi, takroriy qator bo'lmaydi, bitta qatorda ham qarz, ham avans bo'lmaydi. Har xato:
  varaq, qator raqami, ustun va o'zbekcha izoh.
- Yuklashda fayl darhol tekshiriladi: `VALIDATED` yoki `FAILED` (`UPLOADED` holati ishlatilmaydi).
  Fayl `IMPORT_SOURCE` sifatida saqlanadi.
- Qo'llash (`Idempotency-Key`): **bitta tranzaksiyada** bitta `OPENING_BALANCE` hujjati (BQ) yaratiladi.
  Fayl qaytadan tekshiriladi, chunki katalog o'zgargan bo'lishi mumkin. Har qoldiq qatori uchun
  partiya va harakat yoziladi. Ochiq qadoqdagi juftlar joy × tovar × valyuta × tannarx bo'yicha bitta
  ochiq qadoqqa yig'iladi. Mijoz va yetkazib beruvchilar telefon, keyin noyob nom bo'yicha topiladi,
  topilmasa yaratiladi. Qarz `dueDate` bilan yoziladi, avans avans sifatida.
- Bekor qilish: boshlang'ich hujjat oddiy bekor qilish mexanizmi bilan teskari yoziladi (qoldiq, qarz,
  avans). Import qilingan tovardan sotilgan bo'lsa — 409 `BATCH_HAS_SALES` (avval savdolarni bekor
  qiling).

## Audit (FR-TIZ-06)

Yoziladigan amallar:

- Kirish: `auth.login`, `auth.login_failed`, `auth.locked`, `auth.logout`, `auth.password_change`,
  `auth.password_reset`.
- Hujjatlar: `document.post` (barcha hujjat turlari), `document.cancel`.
- Katalog va kontragentlar: kategoriya, belgi, brend, joy, qadoq, tovar (`product.image_update` ham),
  mijoz, yetkazib beruvchi — `*.create`, `*.update`.
- Sozlamalar: `user.update` (til, `PATCH /me`), `company.update`, `company.logo_update`,
  `sms_template.update`.
- SMS va import: `sms.send`, `sms.auto_send`, `import.upload`, `import.apply`, `import.rollback`.

Ro'yxat eng yangisidan, kursor `(createdAt, id)` bo'yicha. Faqat o'z kompaniyasi ko'rinadi.

## Zaxira (FR-TIZ-07, NFR-08)

`scripts/backup.sh` va [docs/backup.md](backup.md): Railway backup'lari va har kuni `pg_dump` bucket'ga,
30 kun saqlanadi, tiklash tartibi va chorakda bir tiklash sinovi. Skript faqat lokal test bazasida
tekshirildi.

## Yangi xato kodlari

| Kod | HTTP | Foydalanuvchi ko'radi | FR |
| --- | --- | --- | --- |
| FILE_TOO_LARGE | 409 | Fayl hajmi katta (rasm ≤ 5 MB) | FR-KAT-06 |
| PHONE_MISSING | 409 | Mijozning telefoni yo'q, SMS yuborib bo'lmaydi | FR-MIJ-10 |
| NO_DEBT | 409 | Mijozning qarzi yo'q (yangi kod, spetsifikatsiyada yo'q) | FR-MIJ-10 |
| TEMPLATE_INVALID | 409 | SMS shablonida noma'lum o'zgaruvchi | FR-HIS-16 |
| REPORT_UNKNOWN | 409 | Bunday hisobot yo'q | FR-HIS-05 |
| FILE_INVALID | 409 | Import fayli o'qilmadi | FR-TIZ-09 |
| IMPORT_HAS_ERRORS | 409 | Xatolar tuzatilmaguncha import qo'llanmaydi | FR-TIZ-09 |
| IMPORT_NOT_APPLIED | 409 | Qo'llanmagan importni bekor qilib bo'lmaydi | FR-TIZ-09 |
| IMPORT_ALREADY_APPLIED | 409 | Import allaqachon qo'llangan yoki bekor qilingan (yangi kod) | FR-TIZ-09 |
| SMS_SEND_FAILED | 502 | SMS provayderi xabarni qabul qilmadi (yangi kod) | FR-MIJ-10 |

## Veb panel shakllaridan farqlar

Veb (`mp-web` `types.ts`, `endpoints.ts`) o'zgarmasdan ishlaydi. Farqlar faqat qo'shimcha:

- `Report`: `groupBy` qo'shildi. `currency` so'rovda ixtiyoriy (standart UZS). Qo'shimcha filtrlar:
  `productId`, `overdueOnly`, `sort`, `limit`.
- `SmsTemplate`: `isDefault`, `provider` qo'shildi.
- `POST /customers/{id}/sms`: vebda `void` kutiladi. Javob 201 va `SmsMessage[]` (veb uni e'tiborsiz
  qoldiradi). Tana `{}` yoki `{currency}`.
- `ImportJob`: `sourceFileId` qo'shildi. `errors[]` ga `sheet` qo'shildi. `UPLOADED` holati
  ishlatilmaydi.
- `Company.logoUrl` — imzolangan nisbiy yo'l (`/api/v1/files/...`). Absolyut bo'lishi uchun
  `PUBLIC_API_URL` ni sozlang. Muddati 1–2 soat: sahifa yangilanganda yangisi olinadi.
- Tovar rasmi: veb `imageFileId` ni ko'radi. Rasmni `GET /files/{id}` (token bilan) orqali o'qiydi
  (yangi endpoint).
- `/notifications/unread-count`, `/notifications/read-all`, `/imports/template`, `GET /imports`,
  `GET /customers/{id}/sms`, `/files/*` — yangi, spetsifikatsiyada yo'q.
- `AuditQuery` ga `entityId`, `userId` qo'shildi.
- Chek: `format` va `locale` parametrlari ixtiyoriy (standart 80 mm, foydalanuvchi tili).

## Standart tanlovlar (egasi o'zgartirishi mumkin)

1. **Hisobot ustunlari** — yuqoridagi jadvaldagicha (FRD qabul mezonlaridan). Spetsifikatsiya bo'yicha
   ular Sprint 5 boshida egasi bilan tasdiqlanishi kerak edi. Ustun qo'shish yoki olib tashlash —
   faqat backend o'zgarishi, veb umumiy jadvalni o'zi chizadi.
2. **Davr standarti:** joriy oy boshidan bugungacha. Savdo hisoboti kun bo'yicha, xarajat hisoboti
   oy bo'yicha guruhlanadi.
3. **Bekor qilingan hujjatlar** savdo, foyda va xarajatga kirmaydi. Kassa va tovar harakatida teskari
   hujjat sanasida ko'rinadi (pul yoki tovar o'sha kuni qaytgan).
4. **Almashtirish** tovar harakatida berilgan tovar — "sotuv", qaytgani — "qaytarish". Savdo hisobotida
   almashtirish summasi 0, faqat tannarx farqi kiradi.
5. **Valyuta o'girish** hujjat darajasida 2 xonaga yaxlitlanadi. Mahsulot foydasi qator darajasida
   yaxlitlanadi. Shuning uchun dollarda mahsulot foydasi jami savdo hisobotidan bir necha sentga farq
   qilishi mumkin (so'mda aniq teng).
6. **Bosh sahifadagi "bugungi savdo"** — qaytarishlar ayirilgan sof summa. `count` — faqat savdolar soni.
7. **Kam qoldiq** — tovar × joy bo'yicha (Sprint 2 dagi `isLow` kabi). Nofaol tovarlar ham hisoblanadi.
8. **Eslatmalar** 08:00 da, tur bo'yicha bitta yig'ma eslatma (har mijoz uchun alohida emas).
   Eskirgan kurs ham eslatma beradi.
9. **SMS:** qarzi bor har valyuta uchun alohida SMS. Avtomatik SMS 10:00 da, muddat o'tgan kuni, 3 kunlik
   oyna bilan, bir muddat uchun bir marta (keyin har kuni takrorlanmaydi). Standart shablon:
   "Hurmatli {name}! Sizning {debt} {currency} qarzingiz bor. To'lov muddati: {dueDate}. {company}".
   Eskiz yangi matnlarni moderatsiyadan o'tkazadi, shablon o'zgarsa Eskiz kabinetida tasdiqlash kerak
   bo'lishi mumkin.
10. **Parolni tiklash kodi** 10 daqiqa o'rniga **5 daqiqa** (FRD FR-TIZ-02 bo'yicha), 5 urinish.
11. **Rasm chegarasi** 5 MB (PNG, JPEG, WebP; SVG va GIF yo'q). **Import fayli** ≤ 10 MB va ≤ 20 000 qator.
12. **Kompaniya telefoni** — erkin matn, 100 belgigacha (bir nechta raqam yozish mumkin). Manzil —
    300 belgigacha.
13. **Chek** standart 80 mm. Logotip faqat PNG yoki JPEG bo'lsa chiqadi (WebP logotip chekda
    ko'rinmaydi). PDF saqlanmaydi.
14. **Import:**
    - Mavjud mijoz va yetkazib beruvchilar telefon, keyin noyob nom bo'yicha topiladi.
    - Import qilingan tovar FIFO'da **birinchi** sotiladi (partiya sanasi mavjud partiyalardan oldin).
    - Hujjat so'mda, bugungi kurs bilan.
    - Bekor qilinganda import yaratgan mijoz va yetkazib beruvchilar o'chirilmaydi.
    - Import qilingan qarzga to'lov qilingan bo'lsa, bekor qilishda u to'lov avansga o'tadi (Sprint 4
      qoidasi).
    - Bekor qilingan importni qayta qo'llab bo'lmaydi: faylni qayta yuklash kerak.
15. **Audit** — faqat o'qish. Saqlash muddati cheklanmagan.
16. **Zaxira** 03:00 Toshkent vaqtida, 30 kun. Tiklash sinovi chorakda bir.

## Testlar

- Unit: `sms.spec` (shablon, formatlar, Eskiz mock HTTP — login, 401 da qayta kirish, rad etish,
  telefon tekshiruvi, env tanlovi), `files.spec` (rasm turi, lokal disk, S3 soxta mijoz bilan, env),
  `translit.spec`, `receipt-pdf.spec` (3 format, haqiqiy PDF, kirill harflari shriftga kiritilgan,
  lenta kengligi, ko'p qator, kirill yorliqlar), `import-format.spec` (CSV, summa, telefon, sana,
  bo'limlar, shablon).
- E2e:
  - `reports.e2e-spec` — 9 hisobot moslashuvi: savdo = savdo − qaytarish, qoldiq = harakat jurnali,
    harakat yakuniy = qoldiq, kassa = Σ to'lov = bosh sahifa, qarzdorlar = Σ CustomerBalance, yetkazib
    beruvchi = Σ SupplierBalance, mahsulot foydasi = savdo; USD o'girish, `cost.view` yashirish,
    ruxsatlar, bosh sahifa raqamlari.
  - `notifications-sms.e2e-spec` — eslatma takrorsizligi (parallel ham), ro'yxat, o'qish; shablon,
    qo'lda va avtomatik SMS (mock yuboruvchi).
  - `files-receipts.e2e-spec` — rasm yuklash va tekshiruv, logotip va imzolangan havola, chek PDF.
  - `imports-audit.e2e-spec` — shablon, qator xatolari, qo'llash (idempotent), bekor qilish, CSV;
    audit ro'yxati, filtrlar, kursor.

## Bajarilmadi

- FR-HIS-14 (Excel eksport) va FR-MIJ-11 (akt-sverka) — tasdiqlanmagan.
- Eski dastur backup formatidan import — format noma'lum, faqat Excel/CSV shablon.
- Eskiz yetkazish holati callback endpointi (holat faqat yuborish javobidan).
- Zaxira skripti haqiqiy Railway muhitida sozlanmagan va ishga tushirilmagan (bu infratuzilma ishi,
  `docs/backup.md`).
- PostgreSQL RLS (ADR-005 qo'shimcha himoya) — hali faqat ilova darajasida filtrlash.
