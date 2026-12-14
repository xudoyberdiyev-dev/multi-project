# Bosqich 3, Sprint 3 — savdo, mijozlar, doimiy Idempotency-Key

Manbalar: FRD (FR-SAV-01..14, FR-OMB-04..08, FR-HIS-01..04, FR-MIJ-01..03 qisman, FR-TIZ-05),
ADR-011, ADR-012, ADR-016, ADR-019. Sxemaga bitta qo'shimcha model qo'shildi (`IdempotencyRecord`),
mavjud modellar va maydonlar o'zgarmadi.

## Arxitektura

| Modul | Vazifa |
| --- | --- |
| `sales` | Savdo: hisoblash (narx, chegirma, avans, qarz), qoldiqdan FIFO chiqarish, avtomatik qadoq ochish, preview, ro'yxat, tafsilot, chek ma'lumoti |
| `customers` | Mijozlar (minimal): ro'yxat va qidiruv, kartochka (valyuta bo'yicha qarz/avans), yaratish, tahrirlash |
| `common/idempotency` | **Doimiy** `Idempotency-Key` ombori (`IdempotencyRecord` jadvali), soatlik tozalash cron'i |
| `documents` | `SALE` (prefiks `SV`) qo'shildi; mijoz balansi qulfi va qarz/avans yozuvlari; savdoni bekor qilish |
| `stock` | `StockService` ga ikki qo'shimcha: yarim qadoq uchun aniq ochiq qadoqdan olish va juft yetmaganda qaysi to'liq qadoqlar ochilishini hisoblash |

Savdo bitta interaktiv tranzaksiyada (NFR-05): idempotency kaliti, mijoz balansi qulfi, sarlavha,
qatorlar, qoldiq (`FOR UPDATE`), kerak bo'lsa qadoq ochish hujjati, to'lovlar, qarz/avans yozuvlari,
audit va idempotency javobi. Qoldiqni faqat `StockService` yozadi.

## Endpointlar

| Metod | Yo'l | Ruxsat | So'rov | Biznes xatolari |
| --- | --- | --- | --- | --- |
| GET | /customers | customer.view | `cursor, limit, q` (ism/telefon), `type` | |
| POST | /customers | customer.manage | `name*, type* (WHOLESALE\|RETAIL), phone, note, smsMode, defaultDueDays, isActive, confirmDuplicate` | PHONE_DUPLICATE_WARNING |
| GET | /customers/{id} | customer.view | | |
| PATCH | /customers/{id} | customer.manage | CustomerInput (qisman) | PHONE_DUPLICATE_WARNING |
| GET | /sales | sale.view | `cursor, limit, from, to (YYYY-MM-DD), saleKind, customerId, locationId, status` | |
| GET | /sales/{id} | sale.view | | |
| POST | /sales/preview | sale.create | SaleInput (Idempotency-Key kerak emas) — 200, hech narsa yozilmaydi | CUSTOMER_REQUIRED, DISCOUNT_FORBIDDEN, PAYMENT_MISMATCH, PRICE_REQUIRED, HALF_PACK_INVALID, RATE_UNAVAILABLE |
| POST | /sales | sale.create | SaleInput, `Idempotency-Key*` — 201 | yuqoridagilar + STOCK_INSUFFICIENT, PACK_OPEN_REQUIRED, PACK_OPEN_FORBIDDEN, IDEMPOTENCY_KEY_REUSED |
| POST | /documents/{id}/cancel | document.cancel | `note*` — savdoni bekor qilish (mavjud mexanizm) | ALREADY_CANCELLED, STOCK_INSUFFICIENT |

**SaleInput:** `saleKind* (WHOLESALE|RETAIL), locationId, customerId, currency* (UZS|USD), lines* (1..500),
discount (butun savdo chegirmasi, pul satri), payments [{method* (CASH|CARD|CLICK_PAYME), currency*, amount* > 0}]
(≤ 10), dueDate (YYYY-MM-DD), allowPackOpening (bool), note`.

Qator: `{productId*, mode*, quantity, size, items, discount}`:

- `FULL_PACK` — `quantity` qadoq;
- `HALF_PACK` — `items: [{size, quantity}]` (o'lchamlar takrorlanmaydi), `quantity` berilmaydi;
- `UNIT` — `size*`, `quantity` juft (ochiq qadoqlardan);
- `PIECE` — dona tovar, `size` (o'lchamsiz — `""`), `quantity` dona.

Javoblar:

- **Sale** (`POST /sales`, `GET /sales/{id}`): `id, type: 'SALE', number, status, documentDate, saleKind,
  locationId, customerId, currency, rate, subtotal, discountTotal, saleDiscount, discountById, total, costTotal*,
  profit*, paid, advanceUsed, debt, dueDate, note, reversedById, createdById, createdAt, lines[], payments[],
  packOpenings[{id, number, status}], receipt`.
  Qator: `id, productId, mode, lineGroup, size, quantity, listPrice, unitPrice, discountAmount, discountById,
  amount, costAmount*`. Yarim qadoq — har tanlangan o'lcham alohida qator, bir xil `lineGroup`.
  `receipt`: `company {name, phone, address}, customer {id, name, phone} | null,
  customerBalance {currency, debt, advance} | null` — mijozning **shu savdodan keyingi** balansi
  (keyingi hujjatlar unga ta'sir qilmaydi).
- **SaleSummary** (`GET /sales`): `id, number, status, documentDate, saleKind, locationId, customerId,
  customerName, currency, total, profit*`. Tartib — yangisi birinchi.
- **SalePreview**: `saleKind, locationId, customerId, currency, rate, subtotal, lineDiscountTotal, saleDiscount,
  discountTotal, total, paid, advanceAvailable, advanceUsed, amountDue, debt, dueDate, customerRequired,
  costTotal*, profit*, lines[{lineIndex, productId, mode, size, quantity, items, listPrice, gross, discountAmount,
  amount, inStock, belowCost, costAmount*}], belowCostLines[], packOpenings[{lineIndex, productId, mode, size,
  packs, requiresConfirmation, allowed}], shortages[{lineIndex, productId, size, requested, available}], ok`.
- **Customer**: `id, name, phone, type, note, smsMode, defaultDueDays, isActive, createdAt`
  (+ `balances[{currency, debt, advance}]` bitta yozuvda).

`*` — faqat `cost.view` bo'lsa (aks holda maydon javobda yo'q).

## Biznes qoidalari

- **Savdo turi va joy (FR-SAV-01):** `locationId` berilmasa: ulgurji → birinchi faol ombor, chakana →
  birinchi faol do'kon (nom bo'yicha). Har qanday faol joy ko'rsatilishi mumkin.
- **Mijoz (FR-SAV-02):** ulgurji savdoda va qarz qoladigan har qanday savdoda majburiy
  (409 `CUSTOMER_REQUIRED`; preview'da `customerRequired: true`, `ok: false`). Chakana naqd savdo — mijozsiz.
  Faol bo'lmagan yoki boshqa kompaniya mijozi — 400.
- **Narx turi (FR-SAV-03, -04):** ulgurji: qadoq = `wholesalePackPrice`, juft = qadoq narxi / qadoqdagi juftlar;
  chakana: juft = `retailUnitPrice`, qadoq = juft narxi × juftlar. Dona tovar — `ProductSize` dagi ulgurji/chakana
  narx. Narx yo'q → 409 `PRICE_REQUIRED`, `errors: [{lineIndex, productId}]`.
- **Valyuta (FR-SAV-06, FR-HIS-01..04):** savdo UZS yoki USD. Katalog narxi boshqa valyutada bo'lsa hujjat
  kursi (Toshkent kuni bo'yicha CBU) bilan o'tkaziladi; kurs yo'q → `RATE_UNAVAILABLE`. Tannarx partiya
  valyutasidan savdo valyutasiga hujjat kursi bilan (T-13: 10 $ × 12 500 → savdo kursi 12 800 da 128 000 so'm).
- **Yarim qadoq (FR-SAV-05):** xaridor o'lchamlarni tanlaydi; tanlov qadoq tarkibidan oshmasligi va butun qadoqqa
  teng bo'lmasligi kerak (409 `HALF_PACK_INVALID`). FIFO bo'yicha bitta to'liq qadoq avtomatik ochiladi
  (alohida `QO` hujjati, `relatedDocId` = savdo), tanlangan juftlar aynan shu qadoqdan olinadi, qolganlari ochiq
  qadoqda qoladi. Narx = tanlangan juftlar × savdo turining juft narxi (T-03: 36×3 + 38×3 = 72 000).
  Alohida `pack.open` huquqi talab qilinmaydi — ochish savdoning o'zi.
- **Juft savdosi (FR-SAV-04, FR-OMB-06, -08):** eng eski ochiq qadoqdan (FIFO). O'lcham yetmasa preview
  `packOpenings` da qaysi qator uchun nechta qadoq ochilishini ko'rsatadi (`requiresConfirmation: true`,
  `allowed` — `pack.open` bormi). `POST` faqat `allowPackOpening: true` va `pack.open` bilan ochadi; aks holda
  409 `PACK_OPEN_REQUIRED` yoki `PACK_OPEN_FORBIDDEN` (`errors` da qator, o'lcham, qadoqlar soni). Hech qachon
  jim ochilmaydi. Ochish ham alohida `QO` hujjati bilan yoziladi.
- **Chegirma (FR-SAV-07):** qator yoki butun savdo uchun summa (pul satri). Faqat `discount.give` bilan
  (aks holda 409 `DISCOUNT_FORBIDDEN`). Qator chegirmasi qator summasidan, butun savdo chegirmasi qatorlar
  yig'indisidan oshmaydi (400). Saqlanadi: `listPrice` (boshlang'ich), `discountAmount`, `amount` (yakuniy),
  `discountById` (qator va hujjat), vaqt — hujjat `createdAt`. `discountTotal` = qator chegirmalari + savdo
  chegirmasi; `total = subtotal − discountTotal`.
- **Tannarxdan past (FR-SAV-08):** preview `belowCostLines` va qator `belowCost` ni hammaga qaytaradi;
  tannarxning o'zi (`costAmount`, `costTotal`, `profit`) faqat `cost.view` bilan. Savdo chegirmasi taqqoslash
  uchun qatorlarga summasi bo'yicha proporsional taqsimlanadi. Ogohlantirish savdoni to'xtatmaydi.
- **To'lov, avans, qarz (FR-SAV-09, -10, -06):** to'lovlar bir nechta usulda, faqat savdo valyutasida
  (boshqasi — 400). Avval mijoz avansi avtomatik ishlatiladi: `advanceUsed = min(avans, total)`,
  `amountDue = total − advanceUsed`; Σ to'lov > `amountDue` → 409 `PAYMENT_MISMATCH`;
  `debt = amountDue − Σ to'lov` → `CounterpartyLedger (DEBT)` va `CustomerBalance.debt` savdo valyutasida.
  Avans ishlatilishi — `ADVANCE` manfiy yozuv. Muddat: `dueDate` (o'tgan sana — 400) yoki bugun (Toshkent) +
  mijozning `defaultDueDays`; faqat qarz bo'lsa.
- **Qoldiq va foyda (FR-SAV-11, FR-OMB-04):** FIFO (eng eski partiya), har qatorda `costAmount`;
  `profit = total − costTotal`. Qoldiq manfiy bo'lmaydi: `SELECT ... FOR UPDATE`; yetmasa 409
  `STOCK_INSUFFICIENT` (barcha yetmagan qatorlar bilan), hech narsa yozilmaydi. Parallel savdolar qatorlarni
  bir xil tartibda (tovar, o'lcham) qulflaydi; deadlock bo'lsa tranzaksiya 3 martagacha qayta uriniladi.
  Mijoz balansi ham qulflanadi — bitta avans ikki marta ishlatilmaydi.
- **Preview (FR-SAV-14):** xuddi shu hisob orqaga qaytariladigan tranzaksiyada bajariladi — hech narsa
  yozilmaydi (qisqa `FOR UPDATE` qulflari bo'ladi). Yetmasliklar xato emas, `shortages` da qaytadi.
- **Bekor qilish (FR-SAV-13, FR-TIZ-05):** `POST /documents/{id}/cancel`. `REVERSAL` hujjati qoldiqni (juftlar
  aynan o'sha ochiq qadoqqa; bo'shagan qadoq qayta `OPEN` bo'ladi, lekin hech qachon to'liq qadoqqa
  aylanmaydi), to'lovlarni (manfiy), qarzni va ishlatilgan avansni teskari yozadi. Qarz bekor qilinganda
  mijozning joriy qarzi kamayadi; qarz allaqachon to'langan bo'lsa ortiqchasi avansga o'tadi.
  Avtomatik `QO` hujjati savdo bilan birga bekor qilinmaydi (qadoq ochiqligicha qoladi).
- **Chek (FR-SAV-12):** tafsilotdagi `receipt` — kompaniya nomi/telefoni/manzili, mijoz va savdodan keyingi
  qarz/avans. PDF va chop etish — Sprint 5.
- **Raqamlar:** `SV-2026-000001` (savdo), avtomatik qadoq ochish — `QO`, bekor qilish — `BK`.

## Doimiy Idempotency-Key (ADR-019 qoida 5)

- Jadval `IdempotencyRecord`: `companyId, userId, key, method, route, requestHash, responseStatus,
  responseBody, documentId, createdAt, expiresAt`; unique `(companyId, userId, key, method, route)`.
  Migratsiya: `20261214090000_idempotency_record` (faqat yangi jadval va indekslar).
- Kalit doirasi — **endpoint**: `route` — Express yo'l shabloni (`/api/v1/documents/:id/cancel`),
  `requestHash` — yo'l parametrlari va tananing kanonik JSON SHA-256 xeshi.
- Yozuv hujjat bilan **bitta tranzaksiyada**: birinchi qadam `INSERT ... ON CONFLICT` (kalitni egallash),
  oxirgi qadam javobni saqlash. Crash bo'lsa ikkalasi ham yo'q. Bir xil kalitli parallel so'rov unique
  indeksda kutadi va birinchisining javobini oladi — hujjat bitta.
- Takror (shu kalit, shu endpoint, shu tana) → saqlangan javob (201). Boshqa tana → 409
  `IDEMPOTENCY_KEY_REUSED`. Xato bilan tugagan so'rov hech narsa saqlamaydi — kalitni qayta ishlatish mumkin.
- Muddat 24 soat: muddati o'tgan yozuv qayta egallanadi (lazy) va har soat (`17 * * * *`) o'chiriladi.

## Yangi biznes xato kodlari (409)

| Kod | Foydalanuvchi ko'radi | FR |
| --- | --- | --- |
| IDEMPOTENCY_KEY_REUSED | Bu Idempotency-Key shu endpointda boshqa so'rov uchun ishlatilgan | ADR-019 |
| CUSTOMER_REQUIRED | Nasiya yoki ulgurji savdo uchun mijoz tanlang | FR-SAV-02 |
| DISCOUNT_FORBIDDEN | Chegirma berish huquqi yo'q | FR-SAV-07 |
| PACK_OPEN_REQUIRED | Qadoq ochish kerak: tasdiqlang (`allowPackOpening: true`) (yangi kod) | FR-OMB-06 |
| PACK_OPEN_FORBIDDEN | Qadoq ochish kerak, lekin huquq yo'q | FR-OMB-06 |
| HALF_PACK_INVALID | Yarim qadoq tarkibi qadoqqa mos emas (yangi kod) | FR-SAV-05 |

Savdoda qayta ishlatilgan: `STOCK_INSUFFICIENT`, `PAYMENT_MISMATCH` (ortiqcha to'lov), `PRICE_REQUIRED`,
`RATE_UNAVAILABLE`, `ALREADY_CANCELLED`, `PHONE_DUPLICATE_WARNING` (mijozlar).

## Chetlanishlar va qarorlar

- Avtomatik qadoq ochish alohida `QO` hujjati (`relatedDocId` = savdo) bilan yoziladi — qadoq ochish tarixi
  bir joyda; savdo bekor qilinganda juftlar ochiq qadoqqa qaytadi, qadoq to'liq bo'lmaydi.
- Yarim qadoq uchun `pack.open` talab qilinmaydi va `allowPackOpening` kerak emas (yarim qadoq tanlovining
  o'zi ochishni bildiradi); juft savdosi uchun esa ikkalasi kerak.
- Chakana savdoda butun qadoq narxi = chakana juft narxi × qadoqdagi juftlar.
- Avans to'lovlardan oldin ishlatiladi; ortiqcha to'lov `amountDue` ga nisbatan tekshiriladi (ortig'i avansga
  o'tkazilmaydi — 409).
- To'lovlar faqat savdo valyutasida (boshqasi — 400), Sprint 2 dagi kabi.
- Butun savdo chegirmasi qatorlarga yozilmaydi: `saleDiscount = discountTotal − Σ qator chegirmalari`.
- `listPrice` 2 xonaga yaxlitlanadi; qator summasi aniq (yaxlitlanmagan) narx × miqdordan hisoblanadi
  (USD ga o'tkazishda farq bo'lmasligi uchun). `unitPrice = amount / quantity`.
- Spetsifikatsiyada ro'yxat filtrlari nomlanmagan: `from, to, saleKind, customerId, locationId, status`
  tanlandi (`saleKind` — `Document.saleKind` bilan bir xil).
- Preview `200` qaytaradi va biznes xatolarining bir qismini (yetmaslik, qadoq ochish, mijoz) xato emas,
  maydon sifatida beradi (`ok: false`).
- Idempotency takrori saqlangan javob tanasini qaytaradi (hujjatning keyingi holati emas). Sprint 2 dagi
  4 ta xotira ombori unit testi so'rov xeshi testlari bilan almashtirildi; xatti-harakat e2e testlarda.
- Chekdagi "savdodan keyingi balans" — mijoz yozuvlarining UUIDv7 tartibi bo'yicha shu savdo yozuvigacha
  yig'indi (mijoz balansi savdo raqamidan oldin qulflanadi).
- Savdo bekor qilinganda qarz allaqachon to'langan bo'lsa (Sprint 4 to'lovlari) ortiqchasi avansga o'tadi.
- `Customer` da boshqa maydonlar (kartochka lentasi, SMS, to'lov qabul qilish) — Sprint 4.

## Standart tanlovlar (egasi o'zgartirishi mumkin)

1. **Doimiy Idempotency jadvali** (`IdempotencyRecord`) — yuqorida; kalit endpointga bog'langan,
   24 soat saqlanadi.
2. **FR-OMB-10:** "faqat to'liq qadoq" qoidasi qadoqli tovarga qo'llanadi; dona (PIECE) tovar ombordan
   do'konga `PIECE` qatori bilan ko'chadi.
3. **`isLow`** tovar × joy bo'yicha hisoblanadi (butun kompaniya bo'yicha emas).
4. **Kirim narxlari `cost.view` siz yashiriladi:** partiya narxlari (`packCost`, `unitCost`), qoldiq qiymati
   (`costValue`), hujjat va savdo `costTotal`/`costAmount`/`profit`. Kirim hujjatining o'z `unitPrice`/`total`
   maydonlari `document.view` bilan ko'rinishda qoldi (Sprint 2 dagi xatti-harakat).

## Testlar

- `test/sales.e2e-spec.ts` — T-01, T-02, T-03, T-04, T-09, T-11, T-12 (parallel savdo, haqiqiy Postgres),
  T-13, standart joy, mijoz majburiyligi, chegirma huquqi, tannarxdan past ogohlantirish, qadoq ochish
  tasdig'i, avans va ortiqcha to'lov, USD savdo, narx yo'qligi, bekor qilish (ochiq qadoq, avans, qarz),
  parallel avans, ro'yxat filtrlari, idempotency.
- `test/idempotency-customers.e2e-spec.ts` — jadvalda saqlanish, boshqa tana → 409, endpoint va foydalanuvchi
  doirasi, bir xil kalitli 5 ta parallel so'rov → bitta hujjat, xatodan keyin qayta urinish, 24 soat muddati va
  tozalash; mijozlar CRUD, telefon takrori, qidiruv, ruxsatlar.
- `src/sales/allocate.spec.ts` — chegirmani taqsimlash.

Bajarilmadi (keyingi sprintlar): mijoz to'lovlari va hisob-kitob varag'i, qaytarish (Sprint 4),
chek PDF/chop etish (Sprint 5), boshqa valyutadagi to'lov.
