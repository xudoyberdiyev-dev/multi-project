# API spetsifikatsiyasi

Dec 9, 2026 · @Azizbee

## Xulosa

MVP API 61 yo'lda 76 ta endpointdan iborat va OpenAPI 3.1 formatida `openapi.yaml` faylida. Spetsifikatsiya rasmiy validatordan o'tdi; uch tomonlama tekshiruv 0 xato ko'rsatdi.

| Tekshiruv | Natija |
| --- | --- |
| OpenAPI 3.1 validator | O'tdi |
| Ekran → API: har ekranda kerakli endpoint bor | 47/47 (S-03 faqat qurilmada ishlaydi) |
| API → ruxsat: har endpointda ma'lum ruxsat kodi | 76/76 — 4 ochiq, 7 kirgan har kim, 65 ruxsat kodi bilan |
| Ekran ruxsati ↔ endpoint ruxsati mos | O'tdi (S-81 printer sozlamasi qurilmada) |
| API maydon → baza: maydon `schema.prisma` da bor | 299 maydon, 0 farq |
| Biznes xato kodi → FR | 28/28 bog'langan |
| Tekshiruvchining ishonchliligi | Ataylab kiritilgan xatolarni topdi (bazada yo'q maydon, noma'lum ruxsat) |

Spetsifikatsiya `api.py` manbasidan generatsiya qilinadi; ekranlar katalogi va ruxsatlar `screens.py` dan, baza maydonlari `schema.prisma` dan olinadi. Bitta joydagi o'zgarish qolgan ikkitasi bilan avtomatik solishtiriladi.

## API konvensiyalari (ADR-019)

Quyidagi 8 qoida barcha endpointlarga taalluqli. Ular ADR-019 sifatida egasi tomonidan 2026-12-09 da tasdiqlangan.

| # | Qoida | Sabab |
| --- | --- | --- |
| 1 | REST + JSON, barcha yo'llar `/api/v1/...` ostida | Mobil va web bitta API'dan foydalanadi (ADR-002, ADR-003); versiya bilan kelajakda buzmasdan o'zgartirish |
| 2 | Kirish: `Authorization: Bearer <access token>` | ADR-017 |
| 3 | Pul summalari JSON'da satr: `"144000.00"`; kurs va birlik tannarxi 4 xonali satr | JSON raqami (float) yaxlitlash xatosi beradi; ADR-015 bilan mos |
| 4 | Xatolar RFC 9457 `application/problem+json` formatida; biznes qoidasi rad etsa — 409 va aniq `code` (masalan, `STOCK_INSUFFICIENT`) | Ilova sababni foydalanuvchiga aniq ko'rsata oladi |
| 5 | Hujjat yaratadigan har bir `POST` `Idempotency-Key` sarlavhasini talab qiladi; bir xil kalit bilan qayta yuborilgan so'rov ikkinchi hujjat yaratmaydi | Internet uzilib "Qayta yuborish" bosilganda savdo ikki marta yozilmasligi (NFR-09) |
| 6 | Ro'yxatlar kursor bilan sahifalanadi: `?cursor=&limit=` (ko'pi bilan 100) | Hujjatlar qo'shilib borganda sahifalar siljimaydi |
| 7 | `cost.view` ruxsati bo'lmasa, tannarx va foyda maydonlari javobdan butunlay olib tashlanadi | Ruxsatlar qoidasi 3 (ekranlar xaritasi) |
| 8 | Savdodan oldin `POST /sales/preview` — summa, avans, qarz, tannarxdan past qatorlar, kerakli qadoq ochish va yetishmovchilikni qaytaradi; hech narsa yozmaydi | Ogohlantirish tannarxni ko'rsatmasdan chiqadi (FR-SAV-08); savat tasdiqlashdan oldin tekshiriladi |

Sana va vaqt ISO 8601 formatida, server vaqti UTC; ilova Toshkent vaqtida ko'rsatadi.

## Endpointlar

Har bir hujjat turi (savdo, kirim, to'lov...) o'z `POST` endpointiga ega, lekin ko'rish va bekor qilish barcha hujjatlar uchun umumiy (`/documents`). So'rov va javob maydonlarining to'liq tavsifi `openapi.yaml` da.

| Metod | Yo'l | Ruxsat | Vazifa | Ekranlar |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/auth/login` | ochiq | Telefon + parol bilan kirish | S-01 |
| POST | `/api/v1/auth/refresh` | ochiq | Access tokenni yangilash | S-01 |
| POST | `/api/v1/auth/logout` | kirgan | Refresh tokenni bekor qilish | S-83 |
| POST | `/api/v1/auth/password-reset/request` | ochiq | SMS kod yuborish | S-02 |
| POST | `/api/v1/auth/password-reset/confirm` | ochiq | Kod bilan yangi parol | S-02 |
| GET | `/api/v1/me` | kirgan | Joriy foydalanuvchi va ruxsatlari | S-03, S-83 |
| PATCH | `/api/v1/me` | kirgan | Ism va tilni o'zgartirish | S-83 |
| POST | `/api/v1/me/password` | kirgan | Parolni o'zgartirish | S-83 |
| GET | `/api/v1/dashboard` | `dashboard.view` | Bosh sahifa ko'rsatkichlari (foyda faqat cost.view bilan) | S-10 |
| GET | `/api/v1/exchange-rates/latest` | kirgan | Oxirgi CBU kursi va eskirganlik belgisi | S-10, S-21 |
| GET | `/api/v1/notifications` | `notification.view` | Eslatmalar ro'yxati | S-11 |
| POST | `/api/v1/notifications/{id}/read` | `notification.view` | O'qilgan deb belgilash | S-11 |
| GET | `/api/v1/categories` | `catalog.view` | Kategoriyalar | S-22, S-60, S-62 |
| POST | `/api/v1/categories` | `catalog.manage` | Kategoriya yaratish | S-62 |
| PATCH | `/api/v1/categories/{id}` | `catalog.manage` | Kategoriyani tahrirlash | S-62 |
| GET | `/api/v1/categories/{id}/attributes` | `catalog.view` | Kategoriya belgilari | S-61, S-62 |
| POST | `/api/v1/categories/{id}/attributes` | `catalog.manage` | Belgi qo'shish | S-62 |
| PATCH | `/api/v1/attributes/{id}` | `catalog.manage` | Belgini tahrirlash | S-62 |
| GET | `/api/v1/brands` | `catalog.view` | Brendlar | S-61, S-63 |
| POST | `/api/v1/brands` | `catalog.manage` | Brend qo'shish | S-63 |
| PATCH | `/api/v1/brands/{id}` | `catalog.manage` | Brendni tahrirlash | S-63 |
| GET | `/api/v1/pack-configs` | `catalog.view` | Qadoq konfiguratsiyalari | S-61, S-64 |
| POST | `/api/v1/pack-configs` | `catalog.manage` | Konfiguratsiya yaratish | S-64 |
| PATCH | `/api/v1/pack-configs/{id}` | `catalog.manage` | Ishlatilmagan konfiguratsiyani tahrirlash | S-64 |
| GET | `/api/v1/products` | `catalog.view` | Modellar: qidiruv (nom, artikul, brend), kategoriya filtri | S-22, S-60 |
| POST | `/api/v1/products` | `catalog.manage` | Model yaratish | S-61 |
| GET | `/api/v1/products/{id}` | `catalog.view` | Model kartochkasi | S-23, S-61 |
| PATCH | `/api/v1/products/{id}` | `catalog.manage` | Modelni tahrirlash yoki sotuvdan chiqarish | S-61 |
| PUT | `/api/v1/products/{id}/prices` | `price.manage` | Narxlar va dona tovar o'lchamlari | S-61 |
| PUT | `/api/v1/products/{id}/image` | `catalog.manage` | Rasm yuklash (bitta) | S-61 |
| GET | `/api/v1/locations` | kirgan | Joylar ro'yxati | S-21, S-30, S-32, S-33, S-36 |
| POST | `/api/v1/locations` | `settings.manage` | Joy qo'shish | S-36 |
| PATCH | `/api/v1/locations/{id}` | `settings.manage` | Joyni tahrirlash | S-36 |
| GET | `/api/v1/stock` | `stock.view` | Qoldiq ro'yxati (costValue faqat cost.view bilan) | S-22, S-30, S-10 |
| GET | `/api/v1/stock/products/{productId}` | `stock.view` | Model qoldig'i: to'liq, ochiq qadoqlar, partiyalar | S-23, S-31, S-33, S-34, S-35 |
| GET | `/api/v1/documents` | `document.view` | Hujjatlar jurnali (tur, sana, kontragent filtri) | S-37 |
| GET | `/api/v1/documents/{id}` | `document.view` | Hujjat tafsiloti (costAmount faqat cost.view bilan) | S-37 |
| POST | `/api/v1/documents/{id}/cancel` | `document.cancel` | Bekor qilish: teskari hujjat yaratadi | S-27, S-37 |
| GET | `/api/v1/documents/{id}/receipt` | `sale.view` | Chek yoki nakladnoy PDF | S-26 |
| GET | `/api/v1/sales` | `sale.view` | Savdolar ro'yxati | S-20 |
| GET | `/api/v1/sales/{id}` | `sale.view` | Savdo tafsiloti | S-27, S-28, S-29 |
| POST | `/api/v1/sales/preview` | `sale.create` | Oldindan hisob: summa, avans, qarz, tannarxdan past qatorlar, qadoq ochish, yetishmovchilik | S-21, S-22, S-23, S-24, S-25 |
| POST | `/api/v1/sales` | `sale.create` | Savdoni tasdiqlash | S-25 |
| POST | `/api/v1/sale-returns` | `return.create` | Mijozdan qaytarish | S-28 |
| POST | `/api/v1/exchanges` | `return.create` | Bir xil narxdagi tovarga almashtirish | S-29 |
| POST | `/api/v1/purchases` | `purchase.create` | Kirim | S-32 |
| POST | `/api/v1/purchase-returns` | `purchase.return` | Yetkazib beruvchiga qaytarish | S-54 |
| POST | `/api/v1/transfers` | `transfer.create` | Ko'chirish | S-33 |
| POST | `/api/v1/pack-openings` | `pack.open` | Qadoqni ochish | S-31, S-34 |
| POST | `/api/v1/write-offs` | `writeoff.create` | Brak va yo'qotish | S-35 |
| POST | `/api/v1/expenses` | `expense.create` | Tovarga oid xarajat (yo'l haqi) | S-32, S-55 |
| GET | `/api/v1/customers` | `customer.view` | Mijozlar: qidiruv, qarz bo'yicha saralash | S-21, S-40 |
| POST | `/api/v1/customers` | `customer.manage` | Mijoz qo'shish | S-21, S-42 |
| GET | `/api/v1/customers/{id}` | `customer.view` | Mijoz kartochkasi (foyda faqat cost.view bilan) | S-41, S-43, S-44, S-45 |
| PATCH | `/api/v1/customers/{id}` | `customer.manage` | Mijozni tahrirlash | S-42 |
| GET | `/api/v1/customers/{id}/ledger` | `customer.view` | Qarz/avans tarixi lentasi | S-41 |
| POST | `/api/v1/customer-payments` | `payment.receive` | Mijozdan to'lov (boshqa valyutada ham) | S-43 |
| POST | `/api/v1/debt-adjustments` | `debt.adjust` | Qarz tuzatish (sababi bilan) | S-44 |
| POST | `/api/v1/customers/{id}/sms` | `sms.send` | Qarz haqida SMS yuborish | S-45 |
| GET | `/api/v1/suppliers` | `supplier.view` | Yetkazib beruvchilar ro'yxati | S-32, S-50 |
| POST | `/api/v1/suppliers` | `supplier.manage` | Yetkazib beruvchi qo'shish | S-32, S-52 |
| GET | `/api/v1/suppliers/{id}` | `supplier.view` | Yetkazib beruvchi kartochkasi | S-51, S-53, S-54 |
| PATCH | `/api/v1/suppliers/{id}` | `supplier.manage` | Tahrirlash | S-52 |
| GET | `/api/v1/suppliers/{id}/ledger` | `supplier.view` | Kirim va to'lovlar lentasi | S-51 |
| POST | `/api/v1/supplier-payments` | `supplier.pay` | Yetkazib beruvchiga to'lov | S-53 |
| GET | `/api/v1/reports/{name}` | `report.view` | 9 hisobotdan biri: sales, stock, movements, product-profit, debtors, top-customers, supplier-debts, cash, expenses | S-70 |
| GET | `/api/v1/company` | kirgan | Kompaniya ma'lumotlari (chek uchun) | S-26, S-80, S-81 |
| PATCH | `/api/v1/company` | `settings.manage` | Kompaniyani tahrirlash | S-80 |
| PUT | `/api/v1/company/logo` | `settings.manage` | Logotip yuklash | S-80 |
| GET | `/api/v1/settings/sms-template` | `settings.manage` | SMS shabloni | S-82 |
| PUT | `/api/v1/settings/sms-template` | `settings.manage` | SMS shablonini saqlash | S-82 |
| POST | `/api/v1/imports` | `import.run` | Fayl yuklash va tekshirish | S-90 |
| GET | `/api/v1/imports/{id}` | `import.run` | Tekshiruv natijasi va oldindan ko'rish | S-90 |
| POST | `/api/v1/imports/{id}/apply` | `import.run` | Boshlang'ich qoldiq hujjatini yaratish | S-90 |
| POST | `/api/v1/imports/{id}/rollback` | `import.run` | Importni to'liq bekor qilish | S-90 |
| GET | `/api/v1/audit-logs` | `audit.view` | Audit jurnali | S-91 |

## Biznes xato kodlari

28 ta kod biznes qoidasi rad etgan holatni bildiradi (HTTP 409). Har biri FRD talabiga bog'langan; ilova kod bo'yicha foydalanuvchiga tushunarli matn ko'rsatadi.

| Kod | Foydalanuvchi ko'radi | FR |
| --- | --- | --- |
| `STOCK_INSUFFICIENT` | Qoldiq yetmaydi: qaysi tovar, o'lcham, qancha bor | FR-OMB-04 |
| `CUSTOMER_REQUIRED` | Nasiya yoki ulgurji savdo uchun mijoz tanlang | FR-SAV-02 |
| `PAYMENT_MISMATCH` | To'lovlar va qarz yig'indisi savdo summasiga teng emas | FR-SAV-09 |
| `DISCOUNT_FORBIDDEN` | Chegirma berish huquqi yo'q | FR-SAV-07 |
| `PACK_OPEN_FORBIDDEN` | Qadoq ochish kerak, lekin huquq yo'q | FR-OMB-06 |
| `PRICE_MISMATCH` | Almashtirishda narxlar teng emas | FR-QAY-04 |
| `RETURN_EXCEEDS_SALE` | Sotilganidan ko'p qaytarib bo'lmaydi | FR-QAY-01 |
| `TRANSFER_FORM_INVALID` | Ombordan do'konga faqat to'liq qadoq ko'chiriladi | FR-OMB-10 |
| `OVERPAYMENT` | Yetkazib beruvchiga qarzdan ortiq to'lab bo'lmaydi | FR-XAR-08 |
| `BATCH_HAS_SALES` | Partiyadan sotilgan, kirimni bekor qilib bo'lmaydi | FR-XAR-10 |
| `ALREADY_CANCELLED` | Hujjat allaqachon bekor qilingan | FR-TIZ-05 |
| `NOTE_REQUIRED` | Qarz tuzatish uchun sabab yozing | FR-MIJ-07 |
| `CONFIG_IN_USE` | Konfiguratsiya ishlatilmoqda, yangisini yarating | FR-KAT-05 |
| `NAME_TAKEN` | Bu nom band | FR-KAT-01 |
| `ARTICLE_TAKEN` | Bu artikul va rang band | FR-KAT-06 |
| `PACK_CONFIG_REQUIRED` | Qadoqli tovarga konfiguratsiya biriktiring | FR-KAT-07 |
| `PRICE_REQUIRED` | Majburiy narx kiritilmagan | FR-KAT-07 |
| `FILE_TOO_LARGE` | Rasm hajmi katta | FR-KAT-06 |
| `PHONE_DUPLICATE_WARNING` | Bu telefon boshqa mijozda bor | FR-MIJ-01 |
| `PHONE_MISSING` | Mijozning telefoni yo'q, SMS yuborib bo'lmaydi | FR-MIJ-10 |
| `TEMPLATE_INVALID` | SMS shablonida noma'lum o'zgaruvchi | FR-HIS-16 |
| `REPORT_UNKNOWN` | Bunday hisobot yo'q | FR-HIS-05 |
| `LOGIN_LOCKED` | 5 marta noto'g'ri parol, 15 daqiqa kuting | FR-TIZ-01 |
| `PASSWORD_WRONG` | Eski parol noto'g'ri | FR-TIZ-01 |
| `CODE_INVALID` | SMS kod noto'g'ri yoki muddati o'tgan | FR-TIZ-02 |
| `FILE_INVALID` | Import fayli o'qilmadi | FR-TIZ-09 |
| `IMPORT_HAS_ERRORS` | Xatolar tuzatilmaguncha import qo'llanmaydi | FR-TIZ-09 |
| `IMPORT_NOT_APPLIED` | Qo'llanmagan importni bekor qilib bo'lmaydi | FR-TIZ-09 |

## QA review va tasdiqlash

API ekranlar, ruxsatlar va baza bilan to'liq mos. QA 2 kamchilikni tuzatdi, 1 ziddiyatni egasi bilan hal qildi va 2 kelajak xavfini qayd etdi.

**Tuzatilgan kamchiliklar**

| Kamchilik | Tuzatish |
| --- | --- |
| S-21, S-22 ekranlarining `sale.create` ruxsati hech bir endpointda tekshirilmas edi | Savdo oqimi tovar qo'shilganda `/sales/preview` ni chaqiradi — ikkala ekran unga bog'landi |
| S-81 (chek va printer) `settings.manage` talab qilardi, lekin server amali yo'q | Printer sozlamasi qurilmada saqlanadi deb belgilandi; chek ma'lumoti `/company` dan |

**Hal qilingan ziddiyat (2026-12-09)**

FR-MIJ-01 va FR-XAR-01 takroriy telefonda ogohlantirish talab qiladi. Qaror: birinchi so'rov `409 PHONE_DUPLICATE_WARNING` qaytaradi; foydalanuvchi "Baribir saqlash" ni bossa, `confirmDuplicate: true` bilan qayta yuboriladi. Maydon `CustomerInput` va `SupplierInput` ga qo'shildi, spetsifikatsiya qayta generatsiya qilinib, 0 xato bilan tekshirildi.

**Kelajak xavflari (MVP'ga ta'sir qilmaydi)**

| Xavf | Nima qilinadi |
| --- | --- |
| Savdo oqimi `sale.create` dan tashqari `catalog.view`, `stock.view`, `customer.view` ga ham tayanadi. MVP'da egasi hammasiga ega; V2'da sotuvchiga faqat `sale.create` berilsa, tovar qidira olmaydi | V2'da rol tuzishda bog'liq ruxsatlar birga taklif qilinadi |
| `/reports/{name}` javobi umumiy formatda (ustunlar + qatorlar); har hisobotning aniq ustunlari FR-HIS-06..13 da qisqa yozilgan | Har hisobot ustunlari Bosqich 3, sprint 5 boshida egasi bilan namunalar ustida tasdiqlanadi |

**Tasdiqlangan (2026-12-09)**

1. ADR-019 — yuqoridagi 8 ta API konvensiyasi.
2. Takroriy telefon uchun `confirmDuplicate` yondashuvi.

Tasdiqdan keyin Bosqich 2 yakuniy QA o'tkaziladi: barcha hujjatlar (FRD, ADR, schema, ekranlar, API) bir-biri bilan yana bir marta solishtiriladi.
