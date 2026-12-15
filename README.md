# Multishop — savdo va ombor tizimi

Oyoq kiyim ulgurji va chakana savdosi uchun savdo va ombor tizimi: katalog (modellar, qadoq
konfiguratsiyalari), ombor qoldig'i, savdo, mijoz va yetkazib beruvchi qarzlari, hisobotlar.
Ko'p kompaniyali (multi-tenant) backend, veb va mobil ilovalar.

## Monorepo tuzilishi (ADR-007)

```
apps/
  api/      NestJS 11 + Prisma 6 + PostgreSQL 16 (backend, Sprint 1–5)
  web/      Next.js 15 egasi paneli (ADR-002, docs/web-panel.md)
  mobile/   React Native (Expo SDK 58) mobil ilova — MVP (ADR-020, docs/mobile.md;
            2026-12-15 egasi Flutter o'rniga React Native'ni tanladi)
packages/
  shared/   @multishop/shared — web va mobil uchun umumiy TS kod (API turlari, pul, xatolar,
            i18n transliteratsiya, savat, idempotency)
docs/       sprint hujjatlari (docs/sprint-1.md … docs/sprint-5.md), zaxira (docs/backup.md)
scripts/    backup.sh — kunlik pg_dump zaxirasi (docs/backup.md)
```

`apps/api/prisma/schema.prisma` — ma'lumotlar bazasining yagona manbai (ADR-004).

## Lokal ishga tushirish

Talablar: Node.js 22 (`.nvmrc`), PostgreSQL 16.

```bash
# 1. Baza (misol)
sudo -u postgres psql -c "CREATE ROLE multishop LOGIN PASSWORD 'multishop' CREATEDB"
sudo -u postgres psql -c "CREATE DATABASE multishop_dev OWNER multishop"

# 2. Muhit o'zgaruvchilari
cp apps/api/.env.example apps/api/.env   # DATABASE_URL, JWT_ACCESS_SECRET (>= 32 belgi), SEED_* ni to'ldiring

# 3. O'rnatish, migratsiya, seed
npm ci
npm run db:migrate          # prisma migrate dev
npm run db:seed             # 31 ruxsat; SEED_* berilsa — kompaniya, "Egasi" roli va egasi
npm run start:dev -w apps/api
```

Ixtiyoriy muhit o'zgaruvchilari (Sprint 5, `apps/api/.env.example` da nomlari bor, qiymatlar git'ga
yozilmaydi): `STORAGE_*` (fayllar: lokal disk yoki S3-mos bucket), `PUBLIC_API_URL` (logotip havolasi),
`ESKIZ_*` (SMS; berilmasa SMS faqat log'ga yoziladi).

API: `http://localhost:3000/api/v1`, tekshiruv: `GET /api/v1/health` → `{"status":"ok"}`.

Production'da `npm run db:deploy` (prisma migrate deploy), `npm run build`, `npm run start:prod -w apps/api`.
`JWT_ACCESS_SECRET` bo'lmasa yoki 32 belgidan qisqa bo'lsa, production'da ilova ishga tushmaydi.

## Testlar

```bash
sudo -u postgres psql -c "CREATE DATABASE multishop_test OWNER multishop"
npm test                    # unit + e2e (apps/api/.env.test dagi lokal test bazasi)
npm run lint -w apps/api
npm run build -w apps/api
```

E2e testlar haqiqiy PostgreSQL'da ishlaydi: boshida test bazasi tozalanib migratsiyalar qo'llanadi
(faqat nomi `_test` bilan tugaydigan baza), har test faylidan oldin jadvallar `TRUNCATE` qilinadi.
CI: `.github/workflows/ci.yml` (Node 22, Postgres 16, migrate deploy, lint, build, test).

Web va mobil (bazasiz):

```bash
npm run lint:shared && npm run typecheck:shared && npm run test:shared   # packages/shared
npm run lint:web && npm run typecheck:web && npm run test:web && npm run build:web
npm run lint:mobile && npm run typecheck:mobile && npm run test:mobile
npm run export:mobile       # expo export (Android JS bundle) — build tekshiruvi
npm run dev:mobile          # Expo dev server (Expo Go / dev build), docs/mobile.md
```

CI: `.github/workflows/web.yml`, `.github/workflows/mobile.yml` (`packages/**` o'zgarsa ikkalasi ham).

## API konvensiyalari (qisqa)

- Barcha yo'llar `/api/v1` ostida; `Authorization: Bearer <access token>` (`@Public()` dan tashqari).
- Xatolar RFC 9457 `application/problem+json`: `{type, title, status, code, detail, errors?}`;
  400 `VALIDATION`, 401 `UNAUTHENTICATED`, 403 `FORBIDDEN`, 404 `NOT_FOUND`, biznes qoidalari — 409 va aniq `code`.
- Pul JSON'da satr: javobda 2 xona (`"144000.00"`), birlik narxi 4 xona; so'rovda faqat satr
  (`^-?\d{1,16}(\.\d{1,2})?$`), JSON son — 400. Hisob-kitob faqat Decimal bilan.
- Access token 15 daqiqa (HS256, `sub` = foydalanuvchi, `cid` = kompaniya); refresh token 30 kun,
  bazada faqat SHA-256 xeshi, har yangilashda almashtiriladi.
- RBAC (ADR-014): `@RequirePermission('catalog.manage')`. Ruxsatlar tokenga yozilmaydi — har so'rovda
  bazadan yuklanadi, shuning uchun rol o'zgarishi va foydalanuvchini o'chirish darhol kuchga kiradi.
- Multi-tenant (ADR-005): har so'rov chaqiruvchining `companyId` si bo'yicha filtrlanadi;
  boshqa kompaniya yozuvi — 404.
- Hujjat yaratuvchi har `POST` (savdo, kirim, ko'chirish, qadoq ochish, brak, xarajat, bekor qilish)
  `Idempotency-Key` sarlavhasini talab qiladi (yo'q bo'lsa 400). Kalit bazada saqlanadi
  (`IdempotencyRecord`, 24 soat) va foydalanuvchi + endpoint doirasida: bir xil kalit va tana →
  birinchi javob qaytadi (201), ikkinchi hujjat yaratilmaydi; boshqa tana → 409 `IDEMPOTENCY_KEY_REUSED`.
- Sana: server UTC'da, biznes kuni (kurs sanasi, hujjat yili, `from`/`to` filtrlari) — Asia/Tashkent.

## Sprint 1 holati

Bajarildi:

- Monorepo, CI, Prisma boshlang'ich migratsiyasi, idempotent seed (31 ruxsat, "Egasi" roli).
- Kirish: login (5 xato → 15 daqiqa blok), refresh rotation, logout, `/me`, parolni almashtirish,
  SMS kod bilan parolni tiklash.
- RBAC va multi-tenant filtrlash, audit jurnali (katalog, joylar, login).
- Katalog: kategoriyalar, belgilar, brendlar, qadoq konfiguratsiyalari, modellar, narxlar, joylar.

Bajarilmadi (keyingi sprintlar):

- Model rasmi yuklash `PUT /products/{id}/image` (fayl saqlash, ADR-018).
- `/dashboard`, `/notifications` (CBU kursi Sprint 2 da qilindi).
- PostgreSQL RLS siyosatlari (ADR-005 qo'shimcha himoya) — hozir faqat ilova darajasida filtrlash.
- Haqiqiy Eskiz.uz SMS yuboruvchi va doimiy (Redis/DB) tiklash kodi ombori — Sprint 5.
  Hozir: `LoggingSmsSender` (kodni log'ga yozmaydi) va xotiradagi `ResetCodeStore`
  (10 daqiqa, 5 urinish; bitta instans uchun).
- Veb (Next.js) va mobil UI (keyin qilindi: web — docs/web-panel.md; mobil — React Native,
  2026-12-15 egasi Flutter o'rniga tanladi, docs/mobile.md).

## Sprint 2 holati — omborlar, kirim, FIFO partiyalar

Batafsil: [docs/sprint-2.md](docs/sprint-2.md).

Bajarildi:

- CBU USD kursi: har kuni 09:00 (Asia/Tashkent) va ishga tushganda olinadi, tarix saqlanadi;
  olib bo'lmasa oxirgi kurs ishlatiladi (`isStale: true`). `GET /exchange-rates/latest`.
- Yetkazib beruvchilar (ro'yxat, yaratish, tahrirlash, qarz balansi), telefon takrori ogohlantirishi.
- Hujjatlar: kirim (har qator — partiya, qadoq tarkibi, to'lov/qarz), qadoqni ochish, ko'chirish,
  brak, tovarga oid xarajat; jurnal va bekor qilish (teskari hujjat).
- Qoldiq kitobi (`StockService`): FIFO, `SELECT ... FOR UPDATE` qulflari, manfiy qoldiq yo'q,
  har o'zgarish `StockMovement` bilan bitta tranzaksiyada. `GET /stock`, `GET /stock/products/{id}`.
- `Product.stockUnits` endi haqiqiy qoldiqni ko'rsatadi.

### Hujjat raqamlari

Format: `<PREFIKS>-<yil>-<6 xonali>` (yil — Asia/Tashkent bo'yicha), har kompaniya, tur va yil uchun
alohida ketma-ketlik (`DocumentSequence`, tranzaksiya ichida atomar).

| Prefiks | Hujjat |
| --- | --- |
| KR | Kirim (PURCHASE) |
| KC | Ko'chirish (TRANSFER) |
| QO | Qadoqni ochish (PACK_OPEN) |
| BR | Brak / yo'qotish (WRITE_OFF) |
| XR | Xarajat (EXPENSE) |
| BK | Bekor qilish (REVERSAL) |
| SV | Savdo (SALE, Sprint 3) |
| MT | Mijozdan to'lov (CUSTOMER_PAYMENT, Sprint 4) |
| QZ | Qarz tuzatish (DEBT_ADJUSTMENT, Sprint 4) |
| YT | Yetkazib beruvchiga to'lov (SUPPLIER_PAYMENT, Sprint 4) |
| QT | Mijozdan qaytarish (SALE_RETURN, Sprint 4) |
| AL | Almashtirish (EXCHANGE, Sprint 4) |
| YQ | Yetkazib beruvchiga qaytarish (PURCHASE_RETURN, Sprint 4) |
| BQ | Boshlang'ich qoldiq importi (OPENING_BALANCE, Sprint 5) |

### Egasi qarori kerak

1. **Idempotency kalitlari uchun doimiy jadval** — Sprint 3 da `IdempotencyRecord` jadvali bilan qilindi
   (standart tanlov, `docs/sprint-3.md`).
2. **`PurchaseLineInput.size`** — dona tovar o'lchami uchun spetsifikatsiyaga qo'shildi (ixtiyoriy).
3. **Ombor → do'kon, dona (PIECE) tovar.** FR-OMB-10 "faqat to'liq qadoq" qoidasi qadoqli tovarga
   qo'llandi; qadog'i yo'q dona tovar PIECE qatori bilan ko'chiriladi. Tasdiqlang.
4. **`isLow`** tovar × joy qatori bo'yicha hisoblanadi (har joyda alohida). Butun kompaniya bo'yicha
   kerak bo'lsa — ayting.
5. **Kirim narxlari va `cost.view`.** Faqat `costTotal`/`costAmount` yashiriladi; kirim hujjatidagi
   `unitPrice`/`total` (aslida partiya narxi) `document.view` bilan ko'rinadi.
6. **Boshqa valyutadagi to'lov** (kirim va xarajatda) hozircha 400 — keyingi sprint.

Bajarilmadi (keyingi sprintlar): yetkazib beruvchi to'lovlari va hisob-kitob varag'i (Sprint 4),
yarim qadoq (HALF_PACK), boshlang'ich qoldiq importi, yetkazib beruvchiga qaytarish.

## Sprint 3 holati — savdo, mijozlar, doimiy Idempotency-Key

Batafsil: [docs/sprint-3.md](docs/sprint-3.md).

Bajarildi:

- Savdo (`/sales`, `/sales/preview`): ulgurji/chakana, to'liq qadoq, yarim qadoq (avtomatik ochish), juft
  (ochiq qadoqlardan FIFO, qadoq ochish faqat tasdiq bilan), dona tovar; UZS/USD (CBU kursi bilan
  o'tkazish); qator va savdo chegirmasi (`discount.give`); tannarxdan past ogohlantirish; bir nechta
  to'lov usuli; avans avtomatik ishlatiladi, qoldiq — mijoz qarzi; FIFO tannarx va foyda; parallel
  savdoda ortiqcha sotish yo'q; bekor qilish (qoldiq, to'lov, qarz, avans teskari); chek ma'lumoti.
- Mijozlar (minimal): ro'yxat va qidiruv, kartochka (qarz/avans), yaratish, tahrirlash, telefon takrori.
- Doimiy `Idempotency-Key` jadvali (yangi additiv migratsiya), endpoint doirasida, hujjat bilan bitta
  tranzaksiyada.

Standart tanlovlar (egasi o'zgartirishi mumkin) va chetlanishlar — `docs/sprint-3.md` da.

Bajarilmadi (keyingi sprintlar): mijoz to'lovlari, hisob-kitob varag'i, qaytarish (Sprint 4), chek PDF va
chop etish (Sprint 5), boshqa valyutadagi to'lov.

## Sprint 4 holati — hisob-kitob, qaytarish, almashtirish

Batafsil: [docs/sprint-4.md](docs/sprint-4.md). Sxema o'zgarmadi (yangi migratsiya yo'q).

Bajarildi:

- Mijozdan to'lov (`/customer-payments`): bir nechta usul, boshqa valyutada (to'lov kunidagi CBU kursi bilan
  qarz valyutasiga, kurs va summa hujjatda), eng eski nasiya savdodan taqsimlash (`DebtAllocation`),
  ortig'i avans; bekor qilish teskari hujjat bilan.
- Qarz tuzatish (`/debt-adjustments`, sabab majburiy), muddati o'tgan qarz, mijoz kartochkasi (qarz/avans
  har valyutada, muddati o'tgan qism, jami xarid va foyda — `cost.view` bilan), ro'yxatda balans va qarz
  bo'yicha saralash, `/customers/{id}/ledger` va `/customers/{id}/timeline`.
- Qaytarish (`/sale-returns`): asl savdo qatori bo'yicha, sotilganidan ko'p emas, butun qadoq → to'liq qadoq,
  juft → ochiq qadoq, asl partiya tannarxi, chegirma bilan qiymat qarzdan va/yoki naqd; brak bo'lsa
  bog'langan brak hujjati. Almashtirish (`/exchanges`): faqat teng narxli tovarga, bitta hujjatda.
- Yetkazib beruvchi: to'lov (`/supplier-payments`, eng eski kirimdan, ortiqcha to'lov yo'q, boshqa
  valyutada), qaytarish (`/purchase-returns`, partiya narxida), kartochka jami, `/ledger`, `/timeline`.
- Qisman to'langan savdoni bekor qilish: to'langan qism boshqa qarzlarga, qolgani avansga.
- Parallel to'lovlar va parallel qaytarishlar uchun haqiqiy Postgres testlari.

Standart tanlovlar (egasi o'zgartirishi mumkin) va veb panel shakllaridan farqlar — `docs/sprint-4.md` da.

Bajarilmadi (keyingi sprintlar): qarz SMS'i (FR-MIJ-10) va SMS shabloni, Eskiz.uz (Sprint 5), hisobotlar,
chek PDF, akt-sverka (tasdiqlanmagan).

## Sprint 5 holati — hisobotlar, bosh sahifa, SMS, chek PDF, fayllar, import, audit

Batafsil: [docs/sprint-5.md](docs/sprint-5.md), zaxira: [docs/backup.md](docs/backup.md).
Sxema: bitta additiv migratsiya (`PasswordResetCode` — parolni tiklash kodi bazada).

Bajarildi:

- 9 hisobot (`GET /reports/{name}`): savdo, qoldiq, tovar harakati, mahsulot foydasi, qarzdorlar, top
  mijozlar, yetkazib beruvchilarga qarz, pul qoldig'i, xarajatlar. Davr, joy, savdo turi filtrlari,
  UZS/USD (har hujjat o'z kursida), tannarx va foyda faqat `cost.view` bilan. Hammasi SQL'da yig'iladi,
  moslashuv qoidalari testlarda tekshiriladi.
- Bosh sahifa (`GET /dashboard`), ilova ichidagi eslatmalar (kunlik, takrorsiz).
- SMS: Eskiz.uz (faqat env bilan) yoki log yuboruvchi, SMS shabloni, qo'lda va avtomatik qarz SMS'i,
  har xabar holati bilan. Parolni tiklash kodi endi bazada.
- Chek (58/80 mm) va A4 nakladnoy PDF, lotin va kirill (DejaVu Sans).
- Fayllar: S3-mos bucket yoki lokal disk, tovar rasmi va logotip (tekshiruv, ≤ 5 MB), kompaniya
  sozlamalari.
- Boshlang'ich qoldiq importi: Excel/CSV shablon, qator xatolari, oldindan ko'rish, bitta hujjat bilan
  qo'llash, to'liq bekor qilish.
- Audit jurnali (`GET /audit-logs`), kirish, hujjat va sozlama amallari yoziladi.
- Zaxira: `scripts/backup.sh` (pg_dump, 30 kun) va tiklash tartibi.

Standart tanlovlar (egasi o'zgartirishi mumkin) va veb panel shakllaridan farqlar — `docs/sprint-5.md` da.

Bajarilmadi: FR-HIS-14 (Excel eksport) va FR-MIJ-11 (akt-sverka) — tasdiqlanmagan; eski dastur backup
formatidan import (format noma'lum); zaxirani Railway'da sozlash (infratuzilma, `docs/backup.md`);
PostgreSQL RLS.
