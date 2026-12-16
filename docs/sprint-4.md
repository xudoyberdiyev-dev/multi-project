# Bosqich 3, Sprint 4 — mijoz va yetkazib beruvchi hisob-kitobi, qaytarish, almashtirish

Manbalar: FRD (FR-MIJ-02..09, FR-QAY-01..05, FR-QAY-07, FR-XAR-07..11), ADR-011, ADR-016, ADR-019,
qabul ssenariylari T-05..T-08. Sxema **o'zgarmadi** (yangi migratsiya yo'q): Sprint 1 da tayyorlangan
`CounterpartyLedger` (`paidCurrency`, `paidAmount`, `conversionRate`), `DebtAllocation`,
`DocumentLine.sourceLineId/isIncoming`, `OpenPackOrigin.RETURN` va hujjat turlari yetarli bo'ldi.

## Arxitektura

| Modul | Vazifa |
| --- | --- |
| `documents/ledger.service` | **Qarz va avansning yagona yozuvchisi** (`LedgerService`): balans qulfi, kredit (to'lov, qaytarish) eng eski qarzdan boshlab `DebtAllocation` bilan, debet (tuzatish, bekor qilingan kredit) avval avansni ishlatib, hujjatni bekor qilishda teskari yozish |
| `documents/counterparty.queries` | Kartochka o'qishlari: muddati o'tgan qarz, ledger lentasi, hujjatlar lentasi, jami ko'rsatkichlar |
| `settlements` | Mijozdan to'lov, qarz tuzatish, yetkazib beruvchiga to'lov |
| `returns` | Mijozdan qaytarish va almashtirish (brak bo'lsa bog'langan brak hujjati) |
| `warehouse/purchase-returns.service` | Yetkazib beruvchiga qaytarish |
| `customers`, `suppliers` | Kartochka (balans, muddati o'tgan qarz, jami), ro'yxatda balans va qarz bo'yicha saralash, `/ledger` va `/timeline` |
| `stock` | `takeFullPacks/takeUnits/takePieces` ga partiya filtri (`batchIds`), `addUnits` ga ochiq qadoq kelib chiqishi (`RETURN`) |
| `sales` | Almashtirishda beriladigan tovar uchun umumiy narxlash va FIFO chiqarish (`postExchangeGoods`, `catalogValue`) |

Har hujjat bitta interaktiv tranzaksiyada: `Idempotency-Key` → qulflar (asl savdo qatori yoki
kontragent balansi `FOR UPDATE`) → kurs → sarlavha → qatorlar va qoldiq (`StockService`) → to'lovlar →
qarz/avans (`LedgerService`) → audit. Deadlock bo'lsa tranzaksiya 3 martagacha qayta uriniladi.

## Endpointlar

| Metod | Yo'l | Ruxsat | So'rov | Biznes xatolari |
| --- | --- | --- | --- | --- |
| POST | /customer-payments | payment.receive | `customerId*, currency*` (qaysi valyutadagi qarz), `payments* [{method*, currency*, amount*}]` (1..10), `note`; `Idempotency-Key*` | RATE_UNAVAILABLE, IDEMPOTENCY_KEY_REUSED |
| POST | /debt-adjustments | debt.adjust | `customerId*, currency*, amount*` (ishorali, ≠ 0), `note` (sabab, majburiy), `dueDate` (musbatda, YYYY-MM-DD); `Idempotency-Key*` | NOTE_REQUIRED |
| POST | /supplier-payments | supplier.pay | `supplierId*, currency*` (qarz valyutasi), `payments*` (1..10), `note`; `Idempotency-Key*` | OVERPAYMENT, RATE_UNAVAILABLE |
| POST | /sale-returns | return.create | SaleReturnInput; `Idempotency-Key*` | RETURN_EXCEEDS_SALE, PAYMENT_MISMATCH, ALREADY_CANCELLED |
| POST | /exchanges | return.create | ExchangeInput; `Idempotency-Key*` | PRICE_MISMATCH, RETURN_EXCEEDS_SALE, STOCK_INSUFFICIENT, PACK_OPEN_REQUIRED, PACK_OPEN_FORBIDDEN, PRICE_REQUIRED |
| POST | /purchase-returns | purchase.return | PurchaseReturnInput; `Idempotency-Key*` | STOCK_INSUFFICIENT, OVERPAYMENT, PAYMENT_MISMATCH, ALREADY_CANCELLED |
| GET | /customers | customer.view | `cursor, limit, q, type, sort (name\|debt)` | |
| GET | /customers/{id} | customer.view | — kartochka (foyda faqat `cost.view` bilan) | |
| GET | /customers/{id}/ledger | customer.view | `cursor, limit` | |
| GET | /customers/{id}/timeline | customer.view | `cursor, limit` (yangi, spetsifikatsiyada yo'q) | |
| GET | /suppliers/{id} | supplier.view | — kartochka (`totals` qo'shildi) | |
| GET | /suppliers/{id}/ledger | supplier.view | `cursor, limit` | |
| GET | /suppliers/{id}/timeline | supplier.view | `cursor, limit` (yangi, spetsifikatsiyada yo'q) | |
| POST | /documents/{id}/cancel | document.cancel | `note*` — endi to'lov, tuzatish, qaytarish, almashtirish va yetkazib beruvchi hujjatlari ham | ALREADY_CANCELLED, STOCK_INSUFFICIENT, HAS_DEPENDENT_DOCUMENTS, OVERPAYMENT, BATCH_HAS_SALES |

**SaleReturnInput:** `saleId*, lines* [{sourceLineId*, quantity*, size, defective}] (1..500),
payments [{method*, currency*, amount*}] (naqd qaytarish, savdo valyutasida, ≤ 10), locationId, note`.

- `sourceLineId` — asl savdo qatori yoki shu savdo bo'yicha almashtirishda **berilgan** tovar qatori.
- Asl qator `FULL_PACK`: `size` berilmasa — `quantity` butun qadoq; `size` bilan — shu o'lchamdan juftlar.
- Asl qator `UNIT` / `HALF_PACK` (yarim qadoqning har o'lcham qatori): juftlar; `PIECE`: dona.
  `size` berilsa asl qator o'lchamiga teng bo'lishi kerak (400).
- `defective: true` — brak (FR-QAY-07), `writeoff.create` huquqi kerak (aks holda 403).
- `locationId` — tovar qaytadigan joy, berilmasa savdo joyi.

**ExchangeInput:** `saleId*, returnLines*` (yuqoridagi qator shakli), `newLines*` (Sprint 3 savdo qatori:
`productId, mode, quantity, size, items`; `discount` ishlatilmaydi — 400), `allowPackOpening, locationId, note`.

**PurchaseReturnInput:** `supplierId*, locationId*, relatedDocId` (shu kirim), `lines*` (StockLineInput:
`productId, mode (FULL_PACK|UNIT|PIECE), quantity, size`), `payments` (yetkazib beruvchi qaytargan pul), `note`.

Javoblar:

- Hujjat yaratuvchi POST'lar — **DocumentView** (Sprint 2 shakli) va qo'shimcha maydonlar:
  `saleKind, dueDate, ledger[{id, customerId, supplierId, kind, currency, amount, dueDate, paidCurrency,
  paidAmount, conversionRate}], relatedDocuments[{id, type, number, status}]` (masalan, qaytarishga bog'langan
  brak hujjati). Qator: `sourceLineId, isIncoming` qo'shildi.
- **Mijoz kartochkasi** (`GET /customers/{id}`): Customer maydonlari +
  `balances[{currency, debt, advance, overdueDebt, oldestDueDate}]` +
  `totals[{currency, salesTotal, returnsTotal, profit*}]`.
  `POST/PATCH /customers` Sprint 3 shaklini qaytaradi (`balances[{currency, debt, advance}]`, `totals` yo'q).
- **Mijozlar ro'yxati**: har qatorda `balances[{currency, debt, advance, overdueDebt, oldestDueDate}]`.
- **Yetkazib beruvchi kartochkasi**: `balances[{currency, debt}]` (o'zgarmadi) +
  `totals[{currency, purchasesTotal, returnsTotal, paymentsTotal}]`.
- **Ledger qatori** (`/ledger`): `id, documentId, documentType, documentNumber, documentStatus, kind (DEBT|ADVANCE),
  currency, amount` (ishorali), `dueDate, paidCurrency, paidAmount, conversionRate, createdAt`.
  Tartib — eng yangisi birinchi (UUIDv7 `id`).
- **Lenta qatori** (`/timeline`): `documentId, type, number, status, documentDate, currency, total, relatedDocId,
  reversalOfId, debtChange[{currency, amount}], advanceChange[{currency, amount}], payments[{method, currency,
  amount}], note`. Kontragentning **barcha** hujjatlari (naqd savdo ham, bekor qilinganlari ham), `documentDate`
  bo'yicha eng yangisi birinchi.

`*` — faqat `cost.view` bo'lsa.

## Biznes qoidalari

### Qarz hisobi (ADR-011)

- `CounterpartyLedger`: musbat `DEBT` — qarz (nasiya savdo, kirim, musbat tuzatish, bekor qilingan kredit);
  manfiy `DEBT` — kredit (to'lov, qaytarish, manfiy tuzatish, bekor qilingan qarz). Har kredit ochiq
  qarzlarga taqsimlanadi (`DebtAllocation`): avval "afzal" hujjat (qaytarishda — shu savdo, bekor qilishda —
  asl hujjat), keyin eng eskisi (UUIDv7 tartibi). Invariant: valyuta bo'yicha ochiq qarzlar qoldig'i = balans
  qarzi; mijozda qarz va avans bir vaqtda musbat bo'lmaydi.
- Balans (`CustomerBalance`, `SupplierBalance`) har yozuvdan oldin `FOR UPDATE` bilan qulflanadi — parallel
  to'lovlar bitta qarzni ikki marta yopmaydi, bitta avans ikki marta ishlatilmaydi. Balans qo'lda
  o'zgartirilmaydi (endpoint yo'q) — faqat hujjatlar orqali (FR-MIJ-07).

### Mijozdan to'lov (FR-MIJ-04..06, -08)

- `currency` — **qaysi valyutadagi qarz to'lanadi** (to'lovchi tanlaydi). Har to'lov qatori boshqa valyutada
  bo'lishi mumkin: to'lov kunidagi CBU kursi bilan qarz valyutasiga o'giriladi (2 xona, HALF_UP).
  T-05: 100 $ qarz, 640 000 so'm, kurs 12 800 → 50 $ yopiladi, 50 $ qoladi.
- Hujjat: `currency` = qarz valyutasi, `rate` = kun kursi, `total` = o'girilgan yig'indi. `Payment` qatorlari
  asl valyuta va summada (kassa hisoboti uchun). Ledger yozuvida `paidCurrency, paidAmount, conversionRate`
  (qarz va avans qismlariga proporsional bo'lingan).
- Qarz eng eski nasiya savdodan kamayadi; ortig'i shu valyutada **avans** (T-06). Avansni keyingi savdo
  avtomatik ishlatadi (Sprint 3 mexanizmi — tekshirildi, test bor).
- Bekor qilish (`/documents/{id}/cancel`): pul teskari yoziladi; qarz to'lov yopgan qarzlarga, ularning
  muddatlari bilan qaytadi; to'lov avans yaratgan bo'lsa avval avans kamayadi.

### Muddat va muddati o'tgan qarz (FR-MIJ-02)

- Muddat Sprint 3 dagidek: savdoda `dueDate` yoki mijozning `defaultDueDays`; qarz tuzatishda ixtiyoriy
  `dueDate`. Har qarz yozuvi o'z muddatini saqlaydi.
- Muddati o'tgan qarz — muddati bugungi (Asia/Tashkent) kundan oldin bo'lgan qarz yozuvlarining
  **yopilmagan qoldig'i**. Kartochka va ro'yxatda `overdueDebt` va `oldestDueDate` valyuta bo'yicha.

### Qarz tuzatish (FR-MIJ-07)

- `amount` ishorali; `note` (sabab) bo'lmasa — 409 `NOTE_REQUIRED`; 0 — 400. Musbat: avval avans
  kamayadi, qolgani qarz (`dueDate` bilan). Manfiy: qarz kamayadi (eng eskisidan), ortig'i avansga.
  Hujjat tarixda va lentada ko'rinadi; bekor qilish mumkin.

### Kartochka (FR-MIJ-03, -09)

- 4 raqam: `balances` dagi UZS/USD `debt` va `advance` (faqat mavjud valyutalar qaytadi; yo'q valyuta — 0).
- `totals` (tasdiqlangan hujjatlar, valyuta bo'yicha): `salesTotal` = savdolar − qaytarishlar,
  `returnsTotal`; `profit` (faqat `cost.view`) = Σ savdo (total − costTotal) − Σ almashtirish costTotal −
  Σ qaytarish (total − costTotal).
- Ro'yxatda `sort=debt`: qarz kamayish tartibida, dollar qarzi **oxirgi kurs** bilan so'mga o'girib
  solishtiriladi; kursor `{s, i}`.

### Qaytarish (FR-QAY-01..03, -05, -07)

- Asl savdo qatori bo'yicha. Savdo `FOR UPDATE` bilan qulflanadi — bir savdoni parallel qaytarish (va bekor
  qilish) navbatga turadi. Bekor qilingan savdo — 409 `ALREADY_CANCELLED`.
- **Chegara:** har asl qator va partiya bo'yicha `sotilgan − avval qaytgan` (bekor qilingan qaytarishlar
  hisobga olinmaydi; bitta so'rovdagi oldingi qatorlar hisobga olinadi). Butun qadoqli qatorda juftlar
  qaytgan bo'lsa, o'sha qadoq "buzilgan": butun qadoq sifatida qaytmaydi, faqat qolgan juftlari.
  Oshsa — 409 `RETURN_EXCEEDS_SALE`, `errors: [{lineIndex, sourceLineId, size, requested, available}]`.
- **Qoldiq:** butun qadoq → to'liq qadoq qoldig'i; juft → ochiq qadoq (shu partiyaning ochiq qadog'i bo'lsa
  unga, aks holda yangi `OpenPack`, `origin = RETURN`). Ochilgan qadoq hech qachon to'liq bo'lmaydi.
  Dona → dona qoldig'i. Tovar **asl partiya tannarxi** bilan kiradi (`StockMovement.unitCost`).
- **Qiymat** — sotilgan narx, chegirma bilan: qator summasi − butun savdo chegirmasining shu qatorga
  tushgan ulushi (summasi bo'yicha proporsional), qaytgan birliklar ulushida (qadoq qatorida juftlar
  bo'yicha). Qator oxirigacha qaytganda summa va tannarx **aniq qoldiq** (tiyin yo'qolmaydi).
- **Tannarx** (`costAmount`, `costTotal`) — asl hujjat valyutasi va kursida; foyda hisoboti qaytarishni
  ayiradi: foyda = Σ SALE (total − costTotal) + Σ EXCHANGE (−costTotal) − Σ SALE_RETURN (total − costTotal).
- **Pul:** `V` — qaytarish qiymati, `R` — naqd qaytarish (`payments`, savdo valyutasida, kassadan chiqadi,
  `R ≤ V`, aks holda 409 `PAYMENT_MISMATCH`). `V − R` mijoz qarzidan ayiriladi (avval shu savdo qarzi),
  ortig'i avans (FR-QAY-05). Mijozsiz savdoda `R = V` bo'lishi shart.
- **Brak (FR-QAY-07):** `defective: true` qatorlar avval qaytariladi, keyin shu hujjat ichida bog'langan
  `WRITE_OFF` (sabab `DAMAGED`, `relatedDocId` = qaytarish, aynan qaytgan partiyalardan) yaratiladi.
  Qaytarishni bekor qilish uchun avval brakni bekor qilish kerak (409 `HAS_DEPENDENT_DOCUMENTS`).
- Raqam: `QT-2026-000001`.

### Almashtirish (FR-QAY-04)

- Bitta `EXCHANGE` hujjati: qaytgan qatorlar (`isIncoming: true`, `sourceLineId`) va berilgan qatorlar
  (`isIncoming: false`). Qaytgan tovar qaytarish qoidalari bilan, berilgan tovar savdo qoidalari bilan
  (asl savdo turi va valyutasi, bugungi narx, FIFO, juft uchun qadoq ochish tasdig'i) yoziladi.
- **Narx tengligi:** qaytgan tovarning hozirgi katalog qiymati (asl savdo turi bo'yicha; narx yo'q bo'lsa
  asl `listPrice`) = berilgan tovarning katalog qiymati. Teng bo'lmasa — 409 `PRICE_MISMATCH`,
  `errors: [{currency, returnedValue, newValue}]` (qoldiqqa tegilmaydi).
- Pul va qarz harakati yo'q (`total = 0`). Berilgan qatorlar summasi = qaytgan tovar sotilgan narxi
  (chegirma bilan) — keyin ularni ham qaytarish mumkin (`sourceLineId` = almashtirish qatori).
  `costTotal` = berilgan tannarx − qaytgan tannarx (foyda shuncha kamayadi).
- Raqam: `AL-2026-000001`.

### Yetkazib beruvchi bilan hisob-kitob (FR-XAR-07..11)

- **To'lov:** qismlab, eng eski kirimdan; boshqa valyutada — kun kursi bilan (mijoz to'lovidagi kabi).
  Qarzdan oshsa — 409 `OVERPAYMENT` (`errors: [{currency, debt, amount}]`), yetkazib beruvchida avans yo'q.
  Pul kassadan chiqadi (`Payment` manfiy). Raqam `YT`.
- **Qaytarish:** tovar faqat shu yetkazib beruvchi kirimlari partiyalaridan (`relatedDocId` bilan — faqat shu
  kirimdan) FIFO olinadi; qiymat — partiya xarid narxi (qadoq: `packCost`, juft/dona: `unitCost`), hujjat
  valyutasi — partiya valyutasi (aralash valyuta — 400, kirim bo'yicha alohida qaytaring). Qarz shu
  kirimlardan boshlab kamayadi; qarzdan ortig'ini yetkazib beruvchi pul bilan qaytaradi (`payments`,
  kassaga kiradi), aks holda 409 `OVERPAYMENT`. Raqam `YQ`.
- **Kirimni bekor qilish (FR-XAR-10, Sprint 2):** partiyada boshqa hujjat harakati bo'lsa (savdo, ko'chirish,
  qaytarish — bekor qilingan bo'lsa ham) — `BATCH_HAS_SALES`. Kirim qarzi qisman to'langan bo'lsa va bekor
  qilish to'langanidan ortiq qarzni kamaytirsa — 409 `OVERPAYMENT` (avval to'lovni bekor qiling).
- FR-XAR-05 (kirimda to'liq/qisman/nasiya to'lov) Sprint 2 da qilingan — o'zgarmadi; kirim qarzi endi
  `LedgerService` taqsimlashida ishtirok etadi.
- **Kartochka va lenta (FR-XAR-11):** balans (qarzimiz) valyuta bo'yicha, `totals`, `/ledger`, `/timeline`.

### Bekor qilish (FR-TIZ-05)

- Bekor qilinadigan turlar: kirim, qadoq ochish, ko'chirish, brak, xarajat, savdo, **mijoz to'lovi, qarz
  tuzatish, yetkazib beruvchi to'lovi, qaytarish, almashtirish, yetkazib beruvchiga qaytarish**.
- Qarz/avans teskari yozuvi — `LedgerService.reverseDocument`: kontragent va valyuta bo'yicha sof ta'sir
  `N = Σ DEBT − Σ ADVANCE`. `N > 0` → kredit (avval asl hujjat qarzi, keyin boshqalari, ortig'i avans;
  yetkazib beruvchida — `OVERPAYMENT`); `N < 0` → debet (avval avans, qolgani qarz, asl kredit yopgan
  qarzlarning muddatlari bilan).
- **Qisman to'langan savdoni bekor qilish** (Sprint 3 ochiq savoli): savdo qarzi 144 000, undan 100 000
  to'langan. Bekor qilganda to'lanmagan 44 000 yopiladi, to'langan 100 000 mijozning boshqa qarzlarini
  kamaytiradi, boshqa qarz bo'lmasa avansga o'tadi (test bor). Pul avtomatik qaytarilmaydi.
- **Bog'liq hujjatlar (409 `HAS_DEPENDENT_DOCUMENTS`):** savdo — tasdiqlangan qaytarish yoki almashtirish
  bo'lsa; almashtirish — berilgan tovari keyin qaytarilgan bo'lsa; qaytarish — bog'langan brak tasdiqlangan
  bo'lsa. Avval bog'liq hujjatlarni bekor qiling (aks holda pul/qoldiq ikki marta qaytardi).

## Hujjat raqamlari (yangi prefikslar)

| Prefiks | Hujjat |
| --- | --- |
| MT | Mijozdan to'lov (CUSTOMER_PAYMENT) |
| QZ | Qarz tuzatish (DEBT_ADJUSTMENT) |
| YT | Yetkazib beruvchiga to'lov (SUPPLIER_PAYMENT) |
| QT | Mijozdan qaytarish (SALE_RETURN) |
| AL | Almashtirish (EXCHANGE) |
| YQ | Yetkazib beruvchiga qaytarish (PURCHASE_RETURN) |

## FR bo'yicha xarita

| FR | Qayerda |
| --- | --- |
| FR-MIJ-02 | Savdo/tuzatish `dueDate`, `overdueByCustomer`, kartochka/ro'yxat `overdueDebt` |
| FR-MIJ-03 | `GET /customers/{id}` `balances`, ro'yxatda `balances`, `sort=debt` |
| FR-MIJ-04..06 | `POST /customer-payments`, `LedgerService.credit` |
| FR-MIJ-07 | `POST /debt-adjustments`, `NOTE_REQUIRED` |
| FR-MIJ-08 | `POST /documents/{id}/cancel` + `LedgerService.reverseDocument` |
| FR-MIJ-09 | Kartochka `totals`, `/customers/{id}/ledger`, `/customers/{id}/timeline` |
| FR-MIJ-10 | **Qilinmadi** — Sprint 5 (pastda) |
| FR-QAY-01..03, -05 | `POST /sale-returns` |
| FR-QAY-04 | `POST /exchanges` |
| FR-QAY-07 | `defective: true` → bog'langan `WRITE_OFF` |
| FR-XAR-07, -08 | `POST /supplier-payments`, `OVERPAYMENT` |
| FR-XAR-09 | `POST /purchase-returns` |
| FR-XAR-10 | Sprint 2 (`BATCH_HAS_SALES`) + to'langan kirimni bekor qilishda `OVERPAYMENT` |
| FR-XAR-11 | `GET /suppliers/{id}` `totals`, `/suppliers/{id}/ledger`, `/suppliers/{id}/timeline` |

## Yangi biznes xato kodlari (409)

| Kod | Foydalanuvchi ko'radi | FR |
| --- | --- | --- |
| OVERPAYMENT | Yetkazib beruvchiga qarzdan ortiq to'lab bo'lmaydi | FR-XAR-08 |
| RETURN_EXCEEDS_SALE | Sotilganidan ko'p qaytarib bo'lmaydi | FR-QAY-01 |
| PRICE_MISMATCH | Almashtirishda narxlar teng emas | FR-QAY-04 |
| NOTE_REQUIRED | Qarz tuzatish uchun sabab yozing | FR-MIJ-07 |
| HAS_DEPENDENT_DOCUMENTS | Hujjatga bog'liq hujjatlar bor (qaytarish, almashtirish, brak) — avval ularni bekor qiling (yangi kod, spetsifikatsiyada yo'q) | FR-TIZ-05 |

Qayta ishlatilgan: `PAYMENT_MISMATCH` (naqd qaytarish qiymatdan katta yoki mijozsiz savdoda to'liq emas),
`ALREADY_CANCELLED` (bekor qilingan savdo/kirim bo'yicha qaytarish), `STOCK_INSUFFICIENT`, `BATCH_HAS_SALES`,
`RATE_UNAVAILABLE`, `IDEMPOTENCY_KEY_REUSED`, `PACK_OPEN_*`, `PRICE_REQUIRED`.

## Chetlanishlar va qarorlar

- **Sxema o'zgarmadi.** Ledger va qaytarish uchun kerakli maydonlar Sprint 1 da tayyor edi.
- **Veb panel shakllari** (`mp-web` `types.ts`) bilan farqlar:
  - `SaleReturnInput` ga `defective` (qator) va `locationId`; `ExchangeInput` ga `allowPackOpening`,
    `locationId`; `PurchaseReturnInput` ga `payments` qo'shildi (hammasi ixtiyoriy — veb o'zgarmasdan ishlaydi).
  - `DebtAdjustmentInput.note` vebda majburiy; API da ixtiyoriy maydon, lekin bo'lmasa 409 `NOTE_REQUIRED`
    (spetsifikatsiya kodi). `dueDate` qo'shildi.
  - `LedgerEntry` ga `documentStatus` qo'shildi.
  - `CustomerDetail.totals` ga `returnsTotal` qo'shildi; `balances` ga `overdueDebt` (vebda ixtiyoriy) va
    `oldestDueDate`. `POST/PATCH /customers` javobida `totals` yo'q (Sprint 3 shakli) — veb yaratgandan keyin
    kartochkani `GET` bilan o'qishi kerak.
  - `SupplierDetail` ga `totals` qo'shildi.
  - `/customers/{id}/timeline` va `/suppliers/{id}/timeline` — yangi (ledger faqat qarz/avans yozuvlarini
    ko'rsatadi, naqd savdo unda yo'q; FR-MIJ-09 "savdo, to'lov, qaytarish bitta lentada" uchun hujjatlar
    lentasi kerak).
  - `POST /customers/{id}/sms` (vebdagi `sendSms`) — qilinmadi, Sprint 5.
- Savdodagi to'lovlar Sprint 3 dagidek faqat savdo valyutasida; boshqa valyuta cheklovi faqat mijoz va
  yetkazib beruvchi **to'lov hujjatlari** uchun olib tashlandi.
- Almashtirishda `newLines` xato maydonlari `newLines.N...` nomi bilan; qoldiq yetishmovchiligida
  `lineIndex` — `newLines` indeksi.
- Savdo bekor qilinganda pul avtomatik qaytarilmaydi: to'langan qism boshqa qarzga yoki avansga o'tadi
  (pulni qaytarish — keyingi hujjat).
- `HAS_DEPENDENT_DOCUMENTS` — yangi kod: qaytarilgan savdoni bekor qilish pulni ikki marta qaytarardi.
- Yetkazib beruvchiga qaytarish partiyasi harakat oladi — kirimni bekor qilish (`BATCH_HAS_SALES`) qaytarish
  bekor qilingandan keyin ham mumkin emas (Sprint 2 qoidasi: partiyada boshqa hujjat harakati bor).

## Standart tanlovlar (egasi o'zgartirishi mumkin)

1. **To'lov valyutasi:** to'lovchi `currency` bilan qaysi valyutadagi qarzni to'layotganini tanlaydi;
   boshqa valyutadagi to'lov qatorlari shu valyutaga kun kursi bilan o'giriladi. Ortiqchasi shu valyutada
   avans bo'ladi (boshqa valyutadagi qarzga avtomatik o'tmaydi).
2. **Musbat qarz tuzatish avval avansni ishlatadi** (mijozda qarz va avans bir vaqtda bo'lmasligi uchun).
3. **Almashtirish narxi:** ikkala tomon **bugungi katalog narxi** bilan solishtiriladi (asl savdo turi va
   valyutasida); qaytgan tovar narxi yo'q bo'lsa — asl `listPrice`. Chegirma hisobga olinmaydi; berilgan
   tovar qatorlari summasi qaytgan tovar sotilgan narxiga (chegirma bilan) tenglanadi.
4. **Naqd qaytarish faqat savdo valyutasida**; mijozsiz savdoda to'liq naqd qaytariladi.
5. **Qaytarish tannarxi asl hujjat kursida** — foyda aynan savdo foydasidan ayiriladi (qaytarish kunidagi
   kurs ishlatilmaydi).
6. **Qaytarish qiymati** — asl qator sof summasining qaytgan birliklar ulushi (qadoq qatorida juftlar
   bo'yicha), 2 xona HALF_UP; qator oxirgi qaytarishida aniq qoldiq.
7. **Butun qadoq qatoridan juft qaytsa**, qadoq "buzilgan" hisoblanadi: o'sha qadoq butun qadoq sifatida
   qaytmaydi (FR-QAY-02, ochilgan qadoq to'liq bo'lmaydi).
8. **Yetkazib beruvchiga qaytarishda aralash valyuta** — 400 (kirim bo'yicha `relatedDocId` bilan qaytaring).
9. **Ro'yxatda `sort=debt`** — dollar qarzi oxirgi CBU kursi bilan so'mga o'girilib solishtiriladi
   (kurs yo'q bo'lsa dollar qarzi 0 deb olinadi).
10. **Muddati o'tgan** — muddat bugungi Toshkent kunidan **oldin** (muddat kuni hali o'tmagan).
11. **Hujjatlar lentasi** bekor qilingan hujjatlarni ham (status bilan) va ularning teskari hujjatlarini
    ko'rsatadi.

## Testlar

- `test/customers-returns.e2e-spec.ts` (18 ta): T-05 (boshqa valyutada to'lov, kurs saqlanadi), T-06,
  eng eski qarzdan taqsimlash (`DebtAllocation`), avans va keyingi savdo, to'lovni bekor qilish (qarz/avans
  qaytadi), validatsiya, idempotency, ruxsatlar; tuzatish (`NOTE_REQUIRED`, manfiy → avans); muddati o'tgan
  qarz, kartochka `totals` (foyda faqat `cost.view`), `sort=debt`, lenta kursori; qisman to'langan savdoni
  bekor qilish; T-07 (juft ochiq qadoqqa, qarzdan ayirish, chegara, aniq qoldiq, bekor qilish); chegirmali
  butun qadoq + naqd qaytarish; mijozsiz chakana; yarim qadoq va dona qaytarish (partiya tannarxi); brak
  (bog'langan hujjat, 403, `HAS_DEPENDENT_DOCUMENTS`); T-08 (almashtirish, `PRICE_MISMATCH`, almashtirilgan
  tovarni qaytarish); yetkazib beruvchi to'lovi (eng eski kirim, `OVERPAYMENT`, dollar, kartochka, lenta,
  bekor qilish); yetkazib beruvchiga qaytarish (pul qaytarish, `BATCH_HAS_SALES`, to'langan kirimni bekor
  qilish → `OVERPAYMENT`); **parallel** 6 ta to'lov bitta qarzga va 5 ta parallel qaytarish bitta savdo
  qatoriga (haqiqiy Postgres).
- `test/sales.e2e-spec.ts` — balans yordamchisi kartochkadagi yangi maydonlarni (`overdueDebt`) e'tiborsiz
  qoldiradi; Sprint 3 savdo bekor qilish testlari yangi `LedgerService` orqali o'tadi.

Bajarilmadi (keyingi sprintlar):

- **FR-MIJ-10 qarz SMS'i** (`POST /customers/{id}/sms`, avtomatik rejim) — SMS shabloni (FR-HIS-16,
  S-82) va haqiqiy Eskiz.uz yuboruvchisi bilan birga Sprint 5 (M8 moduli).
- FR-MIJ-11 akt-sverka PDF — tasdiqlanmagan taklif.
- Kartochka `totals` uchun davr filtri (`from/to`) va hisobotlar (Sprint 5).
