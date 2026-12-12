# Bosqich 3, Sprint 2 — omborlar, kirim, FIFO partiyalar, ko'chirish, qadoq ochish, brak

Manbalar: FRD (FR-OMB-02..12, FR-XAR-02..06, FR-XAR-10, FR-QAY-06, FR-TIZ-05, FR-HIS-01..04),
ADR-011, ADR-012, ADR-013, ADR-015, ADR-016, ADR-019. Sxema o'zgarmadi (`schema.prisma`).

## Arxitektura

| Modul | Vazifa |
| --- | --- |
| `exchange-rates` | CBU USD kursi: `CbuRateClient` (HTTP), kunlik cron 09:00 Asia/Tashkent + ishga tushganda (testdan tashqari), `rateFor(sana)` |
| `suppliers` | Yetkazib beruvchilar va qarz balansi (`SupplierBalance`) |
| `stock` | **Qoldiq kitobi.** `StockService` — qoldiqni yozadigan yagona joy (FIFO tanlash, `FOR UPDATE` qulfi, kamaytirish/ko'paytirish, `StockMovement`); `StockQueryService` — o'qish |
| `documents` | Raqamlash, kurs, sarlavha, jurnal, bekor qilish (teskari hujjat) |
| `warehouse` | Kirim, qadoq ochish, ko'chirish, brak, xarajat |
| `common/idempotency` | `Idempotency-Key` (ADR-019 qoida 5) |

Har hujjat bitta interaktiv tranzaksiyada: sarlavha, qatorlar, partiyalar, joriy qoldiq jadvallari,
`StockMovement`, to'lovlar, qarz yozuvlari va audit (`document.post` / `document.cancel`).

## Endpointlar

Hujjat yaratuvchi barcha `POST` — `Idempotency-Key` majburiy (yo'q → 400). Javob — to'liq `Document` (201).

| Metod | Yo'l | Ruxsat | So'rov | Biznes xatolari |
| --- | --- | --- | --- | --- |
| GET | /exchange-rates/latest | kirgan | | RATE_UNAVAILABLE |
| GET | /suppliers | supplier.view | `cursor, limit, q` (nom/telefon) | |
| POST | /suppliers | supplier.manage | `name*, phone, note, isActive, confirmDuplicate` | PHONE_DUPLICATE_WARNING |
| GET | /suppliers/{id} | supplier.view | | |
| PATCH | /suppliers/{id} | supplier.manage | SupplierInput (qisman) | PHONE_DUPLICATE_WARNING |
| POST | /purchases | purchase.create | `supplierId*, locationId*, currency*, documentDate, lines*, payments, note` | PAYMENT_MISMATCH, RATE_UNAVAILABLE |
| POST | /pack-openings | pack.open | `locationId*, productId*, count*` | STOCK_INSUFFICIENT, RATE_UNAVAILABLE |
| POST | /transfers | transfer.create | `locationId*, toLocationId*, lines*, note` | TRANSFER_FORM_INVALID, STOCK_INSUFFICIENT |
| POST | /write-offs | writeoff.create | `locationId*, writeOffReason*, relatedDocId, lines*, note` | STOCK_INSUFFICIENT |
| POST | /expenses | expense.create | `expenseKind*, relatedDocId, currency*, total*, payments, note` | PAYMENT_MISMATCH |
| GET | /stock | stock.view | `cursor, limit, locationId, categoryId, q, lowOnly` | |
| GET | /stock/products/{productId} | stock.view | `locationId*` | |
| GET | /documents | document.view | `cursor, limit, type, from, to (YYYY-MM-DD), supplierId` | |
| GET | /documents/{id} | document.view | | |
| POST | /documents/{id}/cancel | document.cancel | `note*` | ALREADY_CANCELLED, BATCH_HAS_SALES, STOCK_INSUFFICIENT |

Qatorlar:

- Kirim: `{productId*, mode*, quantity* ≥ 1, unitPrice* (pul satri), size, packItems: [{size, quantity}]}`.
- Ko'chirish/brak: `{productId*, mode*, quantity* ≥ 1, size}`; `mode` — `FULL_PACK` (qadoq), `UNIT`
  (`size` juftlari, ochiq qadoqdan), `PIECE` (dona tovar).
- To'lov: `{method* (CASH|CARD|CLICK_PAYME), currency*, amount* > 0}`.

Javoblar:

- **Document**: `id, type, number, status, documentDate, locationId, toLocationId, customerId, supplierId,
  currency, rate, subtotal, discountTotal, total, costTotal*, expenseKind, writeOffReason, note, relatedDocId,
  reversalOfId, reversedById, createdById, createdAt, lines[], payments[]`.
  Qator: `id, productId, mode, size, quantity, listPrice, unitPrice, discountAmount, amount, costAmount*, batchId`.
  To'lov: `id, method, currency, amount` (ishorali: kassadan chiqim manfiy).
- **DocumentSummary**: `id, type, number, status, documentDate, customerId, supplierId, currency, total`.
- **Stock qatori**: `productId, locationId, fullPacks, openPackUnits, pieces, totalUnits, costValue*, isLow`.
- **Tovar qoldig'i**: `productId, locationId, fullPacks, openPacks[{id, batchId, origin, status, openedAt, items}],
  pieces[{size, quantity}], batches[{id, currency, rate, packCost*, unitsPerPack, unitCost*, receivedAt, packItems, fullPacks}]`.
- **Supplier**: `id, name, phone, note, isActive, createdAt` (+ `balances[{currency, debt}]` bitta yozuvda).

`*` — faqat `cost.view` bo'lsa (aks holda maydon javobda yo'q).

## Biznes qoidalari

- **Qoldiq (FR-OMB-02..04, ADR-011, ADR-016):** joy × tovar × shakl × o'lcham × partiya. Faqat hujjat
  orqali o'zgaradi. Kamaytirishdan oldin qatorlar `SELECT ... FOR UPDATE` bilan qulflanadi; yetmasa
  409 `STOCK_INSUFFICIENT`, `errors: [{lineIndex, productId, size, requested, available}]`, hech narsa yozilmaydi.
- **FIFO (ADR-012):** to'liq qadoq va dona — partiya `receivedAt` (= kirim sanasi) bo'yicha; juftlar —
  eng eski `openedAt` ochiq qadoqdan (FR-OMB-08).
- **Kirim (FR-XAR-02..05):** har qator — alohida partiya (kurs, valyuta, sana). `PACKED`: `mode = FULL_PACK`,
  `unitPrice` — bitta qadoq narxi; tarkib `packItems` yoki modelning konfiguratsiyasi → `BatchPackItem`;
  `unitCost = packCost / unitsPerPack` (4 xona, HALF_UP; 100000.00/15 → 6666.6667). `PIECE`: `mode = PIECE`,
  `size` faol `ProductSize` bilan mos (o'lchamsiz — `""`). `total = Σ quantity × unitPrice`, `costTotal = total`.
  To'lovlar faqat hujjat valyutasida; Σ to'lov > total → `PAYMENT_MISMATCH`; to'lanmagan qism →
  `CounterpartyLedger (DEBT)` va `SupplierBalance.debt`. Faol bo'lmagan tovar/joy/yetkazib beruvchi — 400.
  Kelajakdagi `documentDate` — 400.
- **Qadoq ochish (FR-OMB-05..09):** `count` ta to'liq qadoq FIFO bo'yicha −1, har biriga yangi `OpenPack`
  (origin OPENED) partiya tarkibi bilan. Harakatlar: `FULL_PACK −n` (unitCost = packCost) va
  `OPEN_PACK_UNIT +` (unitCost = partiya unitCost). Bo'shagan ochiq qadoq `EMPTY` bo'ladi va qoldiqda
  ko'rinmaydi; hech qachon to'liq qadoqqa qaytmaydi.
- **Ko'chirish (FR-OMB-10, -11):** partiya va tannarx saqlanadi. Ombor → do'kon: qadoqli tovar faqat
  `FULL_PACK` (aks holda 409 `TRANSFER_FORM_INVALID`, `errors: [{lineIndex, mode}]`). `UNIT` juftlari manzilda
  shu partiyaning OPEN qadog'iga qo'shiladi, bo'lmasa yangi qadoq (origin OPENED, `documentId` = ko'chirish).
- **Brak (FR-QAY-06):** qoldiq FIFO bo'yicha kamayadi; `costAmount`, `costTotal` — so'mda; `total = 0`.
- **Xarajat (FR-XAR-06):** `relatedDocId` faqat shu kompaniyaning kirimi; partiya tannarxiga qo'shilmaydi.
- **Valyuta (FR-HIS-01..04):** CBU JSON (`.../json/USD/{YYYY-MM-DD}/`). Hujjat kursi = hujjat kunigacha
  (Asia/Tashkent) bo'lgan oxirgi kurs; umuman kurs bo'lmasa 409 `RATE_UNAVAILABLE`. Ko'chirish, qadoq ochish,
  brak hujjatlari UZS da; partiya tannarxi hujjat kunidagi kurs bilan so'mga o'tkaziladi (yagona
  `convertAmount` yordamchisi). `isStale` — kurs sanasi bugundan (Toshkent) oldin.
- **Qoldiq ro'yxati (FR-OMB-12):** `totalUnits = Σ fullPacks × unitsPerPack (partiya) + openPackUnits + pieces`;
  `isLow = totalUnits < minStock` (tovar × joy qatori). `costValue` — so'mda, oxirgi kurs bo'yicha
  (to'liq qadoq — `packCost`, juft/dona — `unitCost`). Tugagan tovar ham 0 bilan qoladi.
- **Bekor qilish (FR-TIZ-05, FR-XAR-10):** hujjat o'chirilmaydi. `REVERSAL` hujjati (`reversalOfId`,
  `relatedDocId` = asl) asl harakatlarni, to'lovlarni va qarzni teskari ishora bilan yozadi; summalar manfiy;
  asl hujjat `CANCELLED`. Kirim — partiyalarida boshqa hujjat harakati bo'lsa `BATCH_HAS_SALES`. Qadoq ochish —
  yaratilgan qadoqlar butun bo'lsa (aks holda `STOCK_INSUFFICIENT`), ular `EMPTY` bo'ladi. Ko'chirish/brak —
  manzilda yetmasa `STOCK_INSUFFICIENT`. Teskari hujjat yoki bekor qilingan hujjat → `ALREADY_CANCELLED`.
- **Raqamlar:** `KR` kirim, `KC` ko'chirish, `QO` qadoq ochish, `BR` brak, `XR` xarajat, `BK` bekor qilish;
  `KR-2026-000001`.

## Yangi biznes xato kodlari (409)

| Kod | Foydalanuvchi ko'radi | FR |
| --- | --- | --- |
| STOCK_INSUFFICIENT | Qoldiq yetarli emas | FR-OMB-04 |
| TRANSFER_FORM_INVALID | Ombordan do'konga faqat to'liq qadoq ko'chiriladi | FR-OMB-10 |
| BATCH_HAS_SALES | Partiyadan sotilgan yoki ko'chirilgan, kirimni bekor qilib bo'lmaydi | FR-XAR-10 |
| ALREADY_CANCELLED | Hujjat allaqachon bekor qilingan | FR-TIZ-05 |
| PAYMENT_MISMATCH | To'lov summasi hujjat summasidan oshib ketdi | FR-XAR-05 |
| PHONE_DUPLICATE_WARNING | Bu telefon raqami bilan yozuv bor, tasdiqlang | — |
| RATE_UNAVAILABLE | Valyuta kursi mavjud emas (yangi kod) | FR-HIS-03 |

## Chetlanishlar va qarorlar

- `PurchaseLineInput.size` qo'shildi (ixtiyoriy) — dona tovar o'lchami uchun zarur.
- `Idempotency-Key` ombori xotirada (24 soat, `companyId + userId + kalit`, bitta instans) —
  **egasi qarori kerak:** doimiy jadval. Kalit endpointga bog'lanmagan: boshqa endpointda qayta
  ishlatilsa ham birinchi hujjat qaytadi.
- Ombor → do'kon qoidasi qadoqli tovarga qo'llandi; dona (PIECE) tovar `PIECE` qatori bilan ko'chadi.
- Do'kon → do'kon, ombor → ombor: har qanday shakl.
- `isLow` tovar × joy bo'yicha.
- To'lov faqat hujjat valyutasida (boshqa valyuta — 400, keyingi sprint).
- Kirim, qadoq ochish va boshqa hujjatlar faol bo'lmagan joyda yaratilmaydi; ko'chirish/brak faol
  bo'lmagan (sotuvdan chiqarilgan) tovar uchun ruxsat etiladi.
- Qadoq ochish hujjatida `costTotal` — ochilgan qadoqlar tannarxi (ma'lumot uchun), `total = 0`.
- `DocumentLine` va `StockMovement` da tartib ustuni yo'q — id lar vaqt bo'yicha tartiblangan UUIDv7,
  `ORDER BY id` kiritish tartibini beradi.
- `GET /stock/products/{id}` dagi partiyada qo'shimcha `fullPacks` maydoni.
- `Product.stockUnits` endi barcha joylardagi haqiqiy qoldiq.
