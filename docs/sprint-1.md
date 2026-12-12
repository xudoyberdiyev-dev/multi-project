# Bosqich 3, Sprint 1 — infratuzilma, kirish, katalog, qadoq konfiguratsiyalari

Bu fayl Sprint 1 da backend (`apps/api`) nima qilishi kerakligini bir joyga yig'adi.
Manbalar (Bosqich 2 hujjatlari, egasi 2026-12-08..09 da tasdiqlagan): ADR-001..019,
API spetsifikatsiyasi (`openapi.yaml`, `api.py`), ekranlar katalogi (`screens.py`),
ma'lumotlar bazasi modeli (`apps/api/prisma/schema.prisma` — o'zgarishsiz nusxa).

## Texnologiya (ADR)

| ADR | Qaror |
| --- | --- |
| ADR-003 | Backend — NestJS (TypeScript), har biznes modul alohida NestJS moduli |
| ADR-004 | PostgreSQL + Prisma; `schema.prisma` yagona manba |
| ADR-005 | Bitta baza, har jadvalda `companyId`; RLS qo'shimcha himoya (keyingi sprint) |
| ADR-007 | Monorepo: `apps/api`, `apps/web`, `apps/mobile`, umumiy turlar `packages/` |
| ADR-014 | RBAC: backend rol nomini emas, ruxsat kodini tekshiradi; MVP'da "Egasi" roli hamma ruxsatga ega |
| ADR-015 | Pul `NUMERIC(18,2)`, kurs va birlik tannarxi `NUMERIC(18,4)`, float yo'q |
| ADR-017 | Telefon + parol, bcrypt; access token 15 daqiqa, refresh token 30 kun (bekor qilsa bo'ladi) |
| ADR-019 | API konvensiyalari (pastda) |

## API konvensiyalari (ADR-019)

1. REST + JSON, barcha yo'llar `/api/v1/...` ostida.
2. Kirish: `Authorization: Bearer <access token>`.
3. Pul summalari JSON'da satr: `"144000.00"`; kurs va birlik tannarxi 4 xonali satr.
4. Xatolar RFC 9457 `application/problem+json`; biznes qoidasi rad etsa — **409** va aniq `code`.
5. Hujjat yaratadigan har `POST` `Idempotency-Key` talab qiladi (Sprint 2+ hujjatlarida).
6. Ro'yxatlar kursor bilan: `?cursor=&limit=` (1..100, standart 50), `q` — qidiruv; javob `{ items, nextCursor }`.
7. `cost.view` bo'lmasa tannarx va foyda maydonlari javobdan olib tashlanadi.
8. Savdodan oldin `POST /sales/preview` (Sprint 3).

Sana va vaqt ISO 8601, server UTC'da.

Umumiy xato javoblari: 400 `VALIDATION`, 401 `UNAUTHENTICATED`, 403 `FORBIDDEN`, 404 `NOT_FOUND`.
`Problem` sxemasi: `type`, `title`, `status`, `code`, `detail`, `errors`.

## Sprint 1 endpointlari

| Metod | Yo'l | Ruxsat | So'rov | Javob | Biznes xatolari |
| --- | --- | --- | --- | --- | --- |
| POST | /auth/login | ochiq | LoginRequest | TokenPair | LOGIN_LOCKED |
| POST | /auth/refresh | ochiq | RefreshRequest | TokenPair | |
| POST | /auth/logout | kirgan | RefreshRequest | 204 | |
| POST | /auth/password-reset/request | ochiq | ResetRequest | 204 | |
| POST | /auth/password-reset/confirm | ochiq | ResetConfirm | 204 | CODE_INVALID |
| GET | /me | kirgan | | Me | |
| PATCH | /me | kirgan | MeUpdate | Me | |
| POST | /me/password | kirgan | PasswordChange | 204 | PASSWORD_WRONG |
| GET | /categories | catalog.view | | Category[] | |
| POST | /categories | catalog.manage | CategoryInput | Category | NAME_TAKEN |
| PATCH | /categories/{id} | catalog.manage | CategoryInput | Category | NAME_TAKEN |
| GET | /categories/{id}/attributes | catalog.view | | Attribute[] | |
| POST | /categories/{id}/attributes | catalog.manage | AttributeInput | Attribute | NAME_TAKEN |
| PATCH | /attributes/{id} | catalog.manage | AttributeInput | Attribute | |
| GET | /brands | catalog.view | | Brand[] | |
| POST | /brands | catalog.manage | BrandInput | Brand | NAME_TAKEN |
| PATCH | /brands/{id} | catalog.manage | BrandInput | Brand | NAME_TAKEN |
| GET | /pack-configs | catalog.view | | PackConfig[] | |
| POST | /pack-configs | catalog.manage | PackConfigInput | PackConfig | NAME_TAKEN |
| PATCH | /pack-configs/{id} | catalog.manage | PackConfigInput | PackConfig | CONFIG_IN_USE |
| GET | /products | catalog.view | | sahifa: Product | |
| POST | /products | catalog.manage | ProductInput | Product | ARTICLE_TAKEN, PACK_CONFIG_REQUIRED |
| GET | /products/{id} | catalog.view | | Product | |
| PATCH | /products/{id} | catalog.manage | ProductInput | Product | ARTICLE_TAKEN |
| PUT | /products/{id}/prices | price.manage | ProductPricesInput | Product | PRICE_REQUIRED |
| GET | /locations | kirgan | | Location[] | |
| POST | /locations | settings.manage | LocationInput | Location | NAME_TAKEN |
| PATCH | /locations/{id} | settings.manage | LocationInput | Location | |

Keyinroq (Sprint 1 da emas yoki fayl saqlash kerak): `PUT /products/{id}/image` (Railway bucket, ADR-018),
`GET /exchange-rates/latest` va CBU kursi (Sprint 3), `/dashboard`, `/notifications`.

### Sxemalar (api.py dan)

- **TokenPair**: `accessToken`, `refreshToken`, `expiresIn` (soniya).
- **LoginRequest**: `phone`*, `password`*, `deviceName`.
- **RefreshRequest**: `refreshToken`*.
- **ResetRequest**: `phone`*. **ResetConfirm**: `phone`*, `code`*, `newPassword`*.
- **PasswordChange**: `oldPassword`*, `newPassword`*.
- **Me**: `id`, `phone`, `fullName`, `locale` (UZ_LATN|UZ_CYRL), `companyId`, `permissions` (satrlar).
- **MeUpdate**: `fullName`, `locale`.
- **Category**: `id`, `name`, `isActive`. **CategoryInput**: `name`*, `isActive`.
- **Attribute**: `id`, `categoryId`, `name`, `sortOrder`. **AttributeInput**: `name`*, `sortOrder`.
- **Brand**: `id`, `name`. **BrandInput**: `name`*.
- **PackConfigItem**: `size`*, `quantity`*.
- **PackConfig**: `id`, `name`, `totalUnits`, `items`, `inUse` (biror modelga biriktirilganmi).
- **PackConfigInput**: `name`*, `items`* — `totalUnits` = itemlar `quantity` yig'indisi.
- **ProductSize**: `size`*, `wholesaleUnitPrice`*, `retailUnitPrice`*, `isActive`.
- **AttributeValue**: `attributeDefinitionId`, `value`.
- **Product**: `id`, `categoryId`, `brandId`, `packConfigId`, `imageFileId`, `article`, `name`, `color`,
  `unitKind` (PACKED|PIECE), `minStock`, `isActive`, `priceCurrency` (UZS|USD), `wholesalePackPrice`,
  `wholesaleUnitPrice` (hisoblanadi = wholesalePackPrice / totalUnits, 4 xona), `retailUnitPrice`, `sizes`,
  `attributes`, `stockUnits` (Sprint 2 gacha 0).
- **ProductInput**: `categoryId`*, `brandId`, `packConfigId`, `article`*, `name`*, `color`, `unitKind`*,
  `minStock`, `isActive`, `attributes`.
- **ProductPricesInput**: `priceCurrency`*, `wholesalePackPrice`, `retailUnitPrice`, `sizes`.
- **Location**: `id`, `name`, `type` (WAREHOUSE|STORE), `isActive`. **LocationInput**: `name`*, `type`*, `isActive`.

`*` — majburiy.

## Biznes xato kodlari (Sprint 1 ga tegishlilari)

| Kod | Foydalanuvchi ko'radi | FR |
| --- | --- | --- |
| LOGIN_LOCKED | 5 marta noto'g'ri parol, 15 daqiqa kuting | FR-TIZ-01 |
| PASSWORD_WRONG | Eski parol noto'g'ri | FR-TIZ-01 |
| CODE_INVALID | SMS kod noto'g'ri yoki muddati o'tgan | FR-TIZ-02 |
| NAME_TAKEN | Bu nom band | FR-KAT-01 |
| CONFIG_IN_USE | Konfiguratsiya ishlatilmoqda, yangisini yarating | FR-KAT-05 |
| ARTICLE_TAKEN | Bu artikul va rang band | FR-KAT-06 |
| PACK_CONFIG_REQUIRED | Qadoqli tovarga konfiguratsiya biriktiring | FR-KAT-07 |
| PRICE_REQUIRED | Majburiy narx kiritilmagan | FR-KAT-07 |

## Ruxsatlar (31 ta, screens.py dan)

| Kod | Guruh | Tavsif |
| --- | --- | --- |
| dashboard.view | Bosh sahifa | Bosh sahifani ko'rish |
| cost.view | Tannarx va foyda | Tannarx, partiya narxi va foydani ko'rish |
| catalog.view | Katalog | Modellar va konfiguratsiyalarni ko'rish |
| catalog.manage | Katalog | Kategoriya, belgi, brend, konfiguratsiya, model yaratish va tahrirlash |
| price.manage | Narxlar | Sotuv narxlarini o'zgartirish |
| stock.view | Ombor | Qoldiqni ko'rish |
| purchase.create | Ombor | Kirim kiritish |
| purchase.return | Ombor | Yetkazib beruvchiga qaytarish |
| transfer.create | Ombor | Ko'chirish |
| pack.open | Ombor | Qadoqni ochish |
| writeoff.create | Ombor | Brak va yo'qotish |
| expense.create | Ombor | Tovarga oid xarajat kiritish |
| sale.view | Savdo | Savdolarni ko'rish, chekni qayta chiqarish |
| sale.create | Savdo | Savdo kiritish |
| discount.give | Savdo | Chegirma berish |
| return.create | Savdo | Qaytarish va almashtirish |
| document.view | Hujjatlar | Hujjatlar jurnalini ko'rish |
| document.cancel | Hujjatlar | Hujjatni bekor qilish (teskari hujjat) |
| customer.view | Mijozlar | Mijozlar va qarzlarni ko'rish |
| customer.manage | Mijozlar | Mijoz qo'shish va tahrirlash |
| payment.receive | Mijozlar | Mijozdan to'lov qabul qilish |
| debt.adjust | Mijozlar | Qarz tuzatish hujjati |
| sms.send | Mijozlar | Mijozga SMS yuborish |
| supplier.view | Yetkazib beruvchilar | Ro'yxat va qarzimizni ko'rish |
| supplier.manage | Yetkazib beruvchilar | Qo'shish va tahrirlash |
| supplier.pay | Yetkazib beruvchilar | Yetkazib beruvchiga to'lov |
| report.view | Hisobotlar | Hisobotlarni ko'rish |
| notification.view | Xabarnomalar | Eslatmalarni ko'rish |
| settings.manage | Sozlamalar | Kompaniya, joylar, chek, SMS shabloni |
| import.run | Sozlamalar | Boshlang'ich qoldiq importi |
| audit.view | Sozlamalar | Audit jurnalini ko'rish |

## Biznes qoidalari (Sprint 1)

- **Login (FR-TIZ-01):** telefon + parol; 5 marta ketma-ket noto'g'ri parol → 15 daqiqa bloklanadi (`LOGIN_LOCKED`).
  Muvaffaqiyatli kirish hisoblagichni nolga tushiradi. Faol bo'lmagan foydalanuvchi kira olmaydi.
- **Refresh token (ADR-017):** tasodifiy satr, bazada faqat xeshi (`tokenHash`) saqlanadi, 30 kun.
  Har yangilashda eski token bekor qilinadi va yangisi beriladi (rotation). Logout tokenni bekor qiladi.
  Parol o'zgarsa yoki tiklansa, foydalanuvchining barcha refresh tokenlari bekor qilinadi.
- **Parolni tiklash (FR-TIZ-02):** SMS kod Eskiz.uz orqali (ADR-009, provayder interfeys ortida).
  Sprint 1 da SMS yuboruvchi — interfeys + log'ga yozadigan dev implementatsiya; haqiqiy Eskiz ulanishi Sprint 5.
  `request` javobi telefon bor-yo'qligini oshkor qilmaydi (doim 204).
- **Kategoriya, brend, belgi, joy nomi** kompaniya ichida noyob (`NAME_TAKEN`).
- **Qadoq konfiguratsiyasi (FR-KAT-03..05):** biror modelga biriktirilgan konfiguratsiyani tahrirlab bo'lmaydi (`CONFIG_IN_USE`).
- **Model (FR-KAT-06..07):** `article + color` kompaniya ichida noyob (`ARTICLE_TAKEN`); `PACKED` modelga
  konfiguratsiya majburiy (`PACK_CONFIG_REQUIRED`).
- **Narxlar (FR-KAT-07):** `PACKED` uchun `wholesalePackPrice` va `retailUnitPrice` majburiy; `PIECE` uchun kamida bitta
  `sizes` qatori (o'lchamsiz bo'lsa `size = ""`). Yetishmasa `PRICE_REQUIRED`.
