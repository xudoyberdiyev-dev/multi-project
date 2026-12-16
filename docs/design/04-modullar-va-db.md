# Modullar xaritasi va ma'lumotlar bazasi modeli

Dec 8, 2026 · @Azizbee

## Xulosa

MVP ma'lumotlar bazasi 9 modulda 40 jadval, 21 enum, 282 maydon va 74 tashqi kalitdan iborat. Schema rasmiy Prisma validatoridan o'tdi; ER diagrammalar shu schema'dan avtomatik generatsiya qilindi va teskari tekshiruv 0 farq ko'rsatdi.

| Natija | Holat |
| --- | --- |
| Prisma schema (`schema.prisma`, yagona manba) | Prisma 6 validatoridan o'tdi |
| ER diagrammalar (to'liq + 9 modul) | Schema'dan avtomatik, qo'lda chizilmagan |
| Schema ↔ ER moslik | Avtomatik tekshiruv: 40/40 jadval, 282/282 maydon, 74/74 munosabat |
| Tekshiruvchining ishonchliligi | Ataylab kiritilgan 3 xatoning 3 tasini topdi |
| `company_id` (ADR-005) | Global 3 jadvaldan (`Company`, `Permission`, `ExchangeRate`) boshqa hammasida bor |

QA review topgan 1 ta biznes savol va 1 ta texnik qaror 2026-12-09 da egasi tomonidan hal qilindi. Schema yakuniy va tasdiqlangan.

## Modullar xaritasi

Backend 14 ta NestJS modulidan iborat (ADR-003). Operatsiya modullari qoldiq, qarz yoki pulni o'zi o'zgartirmaydi: ular hujjat tuzib, uni hujjat dvigateliga beradi. Faqat dvigatel tasdiqlash tranzaksiyasida ombor va qarz modullarini chaqiradi.

*Diagram: Barcha operatsiyalar hujjat dvigateli orqali qoldiq, qarz va pulga yoziladi (modullar xaritasi · 14 modul, 4 qatlam)*

| Qatlam | Modul | Maqsad | Jadvallar | Bog'liq modullar | Talablar |
| --- | --- | --- | --- | --- | --- |
| Operatsiya | Xarid | Kirim, yetkazib beruvchiga qaytarish, xarajat | M4: `Supplier` | Hujjat dvigateli, Katalog | FR-XAR-01..06, 09..11 |
| Operatsiya | Savdo | Savdo, yarim qadoq, chegirma, qaytarish, almashtirish, chek | M5 orqali | Hujjat dvigateli, Katalog, Fayllar | FR-SAV-01..14, FR-QAY-01..05 |
| Operatsiya | To'lovlar | Mijozdan to'lov, yetkazib beruvchiga to'lov, qarz tuzatish | M5 orqali | Hujjat dvigateli, Qarz va pul | FR-MIJ-04..08, FR-XAR-07..08 |
| Operatsiya | Import | Backup yoki Excel'dan boshlang'ich qoldiq | M9: `ImportJob` | Hujjat dvigateli, Katalog, Fayllar | FR-TIZ-09 |
| Yadro | Hujjat dvigateli | Raqamlash, tasdiqlash, bekor qilish, tranzaksiya | M5 | Ombor, Qarz va pul, Valyuta, Audit | ADR-011, ADR-016 |
| Hisob | Ombor | Qoldiq, partiyalar, FIFO, qadoq ochish, ko'chirish, brak | M3 | Katalog | FR-OMB-01..12, FR-QAY-06..07 |
| Hisob | Qarz va pul | Qarz, avans, taqsimlash, kassa, balanslar, mijozlar | M4: `Customer`, M6 | Valyuta | FR-MIJ-01..03, 09 |
| Hisob | Valyuta | CBU kursini kunlik olish, eskirgan kurs belgisi | M7 | — | FR-HIS-01..03 |
| O'quvchi | Hisobotlar | 9 ta hisobot, tanlangan valyutada | Faqat o'qiydi: M3, M5, M6 | Valyuta | FR-HIS-04..13 |
| O'quvchi | Xabarnomalar va SMS | Kam qoldiq, muddati o'tgan qarz, SMS | M8 | Ombor, Qarz va pul | FR-HIS-15..16, FR-MIJ-10, ADR-009 |
| Asos | Katalog | Kategoriya, belgilar, qadoq konfiguratsiyasi, model, narx | M2 | Fayllar | FR-KAT-01..10 |
| Asos | Kirish, ruxsat va sozlamalar | Telefon + parol, tokenlar, ruxsatlar, kompaniya ma'lumotlari, til | M1 | Fayllar | FR-TIZ-01..04, 08, ADR-014, ADR-017 |
| Asos | Audit jurnali | Har amalni jurnalga yozish | M1: `AuditLog` | — | FR-TIZ-06 |
| Asos | Fayllar | Bucket'ga yuklash, logotip, rasm, chek PDF | M9: `FileObject` | — | ADR-018 |

## Model asoslari

Baza uchta g'oyaga qurilgan: har amal hujjat, hujjat harakatlarni yaratadi, joriy holat esa harakatlar yig'indisi. Bu ADR-011, ADR-012 va ADR-016 ni amalga oshiradi.

**1. Hujjat → harakatlar**

Har bir operatsiya `Document` (sarlavha) va `DocumentLine` (qatorlar) sifatida yoziladi. Tasdiqlashda bitta tranzaksiyada uch turdagi harakat yaratiladi:

| Harakat jadvali | Nimani yozadi | Joriy holat keshi |
| --- | --- | --- |
| `StockMovement` | Tovar: joy, partiya, shakl, o'lcham, ±miqdor, tannarx | `StockFullPack`, `OpenPack` + `OpenPackItem`, `StockPiece` |
| `CounterpartyLedger` | Qarz va avans: mijoz yoki yetkazib beruvchi, valyuta, ±summa, muddat | `CustomerBalance`, `SupplierBalance` |
| `Payment` | Pul: to'lov usuli, valyuta, ±summa | Hisobotda yig'iladi |

Bekor qilish — `REVERSAL` turidagi yangi hujjat, `reversalOfId` orqali asl hujjatga bog'lanadi va barcha harakatlarni teskari ishora bilan takrorlaydi. Asl hujjat `CANCELLED` holatiga o'tadi, lekin o'chirilmaydi.

**2. Qoldiqning uch shakli**

| Shakl | Jadval | Miqdor birligi | Misol |
| --- | --- | --- | --- |
| To'liq qadoq | `StockFullPack` | qadoq | 5 qadoq "Bolalar 36–39" |
| Ochiq qadoq | `OpenPack` + `OpenPackItem` | juft, o'lcham bo'yicha | 1 ochiq qadoq: 36×3, 37×1, 38×3, 39×3 |
| Dona tovar | `StockPiece` | dona | 12 ta ko'rpa |

Har bir ochiq qadoq alohida yozuv: u qaysi hujjat bilan ochilgani, qaysi partiyadan ekani va qayerda turgani ma'lum. Juft sotuvida eng eski ochiq qadoqdan olinadi (`openedAt` bo'yicha). Bo'shagan qadoq `EMPTY` holatiga o'tadi.

**3. Partiya va FIFO**

Har bir kirim qatori (yoki boshlang'ich qoldiq qatori) bitta `Batch` yaratadi: xarid narxi, valyuta, kurs, qadoqdagi juftlar soni. Kirimda qadoq tarkibi standartdan farq qilsa, haqiqiy tarkib `BatchPackItem` da saqlanadi (FR-XAR-03). Barcha qoldiq jadvallari partiya bo'yicha yuritiladi, shuning uchun sotuv, qaytarish va foyda aniq partiyaga bog'lanadi.

**4. Bir vaqtda yozish**

Hujjat tasdiqlanayotganda tegishli qoldiq qatorlari `SELECT ... FOR UPDATE` bilan bloklanadi, qoldiq tekshiriladi va kamaytiriladi (ADR-016). Ikkinchi so'rov birinchisi tugashini kutadi va qoldiq yetmasa rad etiladi (T-12).

## ER: kompaniya, katalog, ombor

Quyidagi diagrammalar `schema.prisma` dan avtomatik generatsiya qilingan. Har modulning o'z jadvallari to'liq maydonlari bilan, boshqa moduldagi bog'liq jadvallar esa faqat nomi bilan ko'rsatilgan. `Company` bilan bog'lanishlar faqat M1 diagrammasida chiziladi.

### M1 Kompaniya va kirish nazorati

Kompaniya (tenant), foydalanuvchi, rollar va ruxsatlar (ADR-014), tokenlar (ADR-017) va audit jurnali (FR-TIZ-06).

```mermaid
erDiagram
  Company {
    String id PK
    String name
    String phone "ixtiyoriy"
    String address "ixtiyoriy"
    String logoFileId FK, UK "ixtiyoriy"
    DateTime createdAt
  }
  User {
    String id PK
    String companyId FK
    String phone UK
    String passwordHash
    String fullName
    Locale locale
    Boolean isActive
    Int failedLogins
    DateTime lockedUntil "ixtiyoriy"
    DateTime createdAt
  }
  Role {
    String id PK
    String companyId FK
    String name
    Boolean isSystem
  }
  Permission {
    String code PK
    String groupName
    String description
  }
  RolePermission {
    String roleId PK, FK
    String companyId
    String permissionCode PK, FK
  }
  UserRole {
    String userId PK, FK
    String companyId
    String roleId PK, FK
  }
  RefreshToken {
    String id PK
    String companyId
    String userId FK
    String tokenHash UK
    String deviceName "ixtiyoriy"
    DateTime expiresAt
    DateTime revokedAt "ixtiyoriy"
    DateTime createdAt
  }
  AuditLog {
    String id PK
    String companyId FK
    String userId FK "ixtiyoriy"
    String action
    String entityType
    String entityId "ixtiyoriy"
    Json payload "ixtiyoriy"
    DateTime createdAt
  }
  FileObject |o--o| Company : "logoFileId"
  Company ||--o{ User : "companyId"
  Company ||--o{ Role : "companyId"
  Role ||--o{ RolePermission : "roleId"
  Permission ||--o{ RolePermission : "permissionCode"
  User ||--o{ UserRole : "userId"
  Role ||--o{ UserRole : "roleId"
  User ||--o{ RefreshToken : "userId"
  User |o--o{ AuditLog : "userId"
  Company ||--o{ AuditLog : "companyId"
  Company ||--o{ Category : "companyId"
  Company ||--o{ Brand : "companyId"
  Company ||--o{ PackConfig : "companyId"
  Company ||--o{ Product : "companyId"
  Company ||--o{ Location : "companyId"
  Company ||--o{ Customer : "companyId"
  Company ||--o{ Supplier : "companyId"
  Company ||--o{ Document : "companyId"
  User ||--o{ Document : "createdById"
  User |o--o{ Document : "discountById"
  User |o--o{ DocumentLine : "discountById"
  Company ||--o| SmsTemplate : "companyId"
  Company ||--o{ SmsMessage : "companyId"
  Company ||--o{ Notification : "companyId"
  Company ||--o{ FileObject : "companyId"
  Company ||--o{ ImportJob : "companyId"
  Company ||--o{ DocumentSequence : "companyId"
```

### M2 Katalog

Kategoriya, qo'shimcha belgilar (FR-KAT-02), brend, qadoq konfiguratsiyasi va model (FR-KAT-03..09). Qadoq konfiguratsiyasi modeldan alohida va ko'p modelga biriktiriladi. Qadoqli tovar narxi modelda; dona tovar (masalan, ko'rpa) o'lchamlari va narxlari ProductSize jadvalida (2026-12-09 qarori).

```mermaid
erDiagram
  Category {
    String id PK
    String companyId FK
    String name
    Boolean isActive
  }
  AttributeDefinition {
    String id PK
    String companyId
    String categoryId FK
    String name
    Int sortOrder
  }
  Brand {
    String id PK
    String companyId FK
    String name
  }
  PackConfig {
    String id PK
    String companyId FK
    String name
    Int totalUnits
    DateTime createdAt
  }
  PackConfigItem {
    String packConfigId PK, FK
    String companyId
    String size PK
    Int quantity
  }
  Product {
    String id PK
    String companyId FK
    String categoryId FK
    String brandId FK "ixtiyoriy"
    String packConfigId FK "ixtiyoriy"
    String imageFileId FK, UK "ixtiyoriy"
    String article
    String name
    String color
    ProductUnitKind unitKind
    Int minStock "ixtiyoriy"
    Boolean isActive
    Currency priceCurrency
    Decimal wholesalePackPrice "ixtiyoriy"
    Decimal retailUnitPrice "ixtiyoriy"
    DateTime createdAt
    DateTime updatedAt
  }
  ProductSize {
    String productId PK, FK
    String companyId
    String size PK
    Decimal wholesaleUnitPrice
    Decimal retailUnitPrice
    Boolean isActive
  }
  ProductAttributeValue {
    String productId PK, FK
    String companyId
    String attributeDefinitionId PK, FK
    String value
  }
  Category ||--o{ AttributeDefinition : "categoryId"
  PackConfig ||--o{ PackConfigItem : "packConfigId"
  Category ||--o{ Product : "categoryId"
  Brand |o--o{ Product : "brandId"
  PackConfig |o--o{ Product : "packConfigId"
  FileObject |o--o| Product : "imageFileId"
  Product ||--o{ ProductSize : "productId"
  Product ||--o{ ProductAttributeValue : "productId"
  AttributeDefinition ||--o{ ProductAttributeValue : "attributeDefinitionId"
  Product ||--o{ Batch : "productId"
  Product ||--o{ StockMovement : "productId"
  Product ||--o{ DocumentLine : "productId"
```

### M3 Ombor va qoldiq

Joylar, partiyalar (ADR-012), qoldiqning uch shakli va harakat jurnali (ADR-011).

```mermaid
erDiagram
  Location {
    String id PK
    String companyId FK
    String name
    LocationType type
    Boolean isActive
  }
  Batch {
    String id PK
    String companyId
    String productId FK
    String sourceLineId FK, UK
    Currency currency
    Decimal rate
    Decimal packCost "ixtiyoriy"
    Int unitsPerPack "ixtiyoriy"
    Decimal unitCost
    DateTime receivedAt
  }
  BatchPackItem {
    String batchId PK, FK
    String companyId
    String size PK
    Int quantity
  }
  StockFullPack {
    String companyId
    String locationId PK, FK
    String batchId PK, FK
    Int quantity
  }
  OpenPack {
    String id PK
    String companyId
    String locationId FK
    String batchId FK
    OpenPackOrigin origin
    OpenPackStatus status
    DateTime openedAt
    String documentId FK
  }
  OpenPackItem {
    String openPackId PK, FK
    String companyId
    String size PK
    Int quantity
  }
  StockPiece {
    String companyId
    String locationId PK, FK
    String batchId PK, FK
    String size PK
    Int quantity
  }
  StockMovement {
    String id PK
    String companyId
    String documentId FK
    String lineId FK "ixtiyoriy"
    String locationId FK
    String productId FK
    String batchId FK
    String openPackId FK "ixtiyoriy"
    StockForm form
    String size
    Int quantity
    Decimal unitCost
    DateTime createdAt
  }
  Product ||--o{ Batch : "productId"
  DocumentLine ||--o| Batch : "sourceLineId"
  Batch ||--o{ BatchPackItem : "batchId"
  Location ||--o{ StockFullPack : "locationId"
  Batch ||--o{ StockFullPack : "batchId"
  Location ||--o{ OpenPack : "locationId"
  Batch ||--o{ OpenPack : "batchId"
  Document ||--o{ OpenPack : "documentId"
  OpenPack ||--o{ OpenPackItem : "openPackId"
  Location ||--o{ StockPiece : "locationId"
  Batch ||--o{ StockPiece : "batchId"
  Document ||--o{ StockMovement : "documentId"
  DocumentLine |o--o{ StockMovement : "lineId"
  Location ||--o{ StockMovement : "locationId"
  Product ||--o{ StockMovement : "productId"
  Batch ||--o{ StockMovement : "batchId"
  OpenPack |o--o{ StockMovement : "openPackId"
  Location |o--o{ Document : "locationId"
  Location |o--o{ Document : "toLocationId"
```

## ER: kontragentlar, hujjatlar, pul va qarz

### M4 Kontragentlar

Mijozlar (SMS rejimi va odatiy nasiya muddati bilan, FR-MIJ-01..02) va yetkazib beruvchilar.

```mermaid
erDiagram
  Customer {
    String id PK
    String companyId FK
    String name
    String phone "ixtiyoriy"
    CustomerType type
    String note "ixtiyoriy"
    SmsMode smsMode
    Int defaultDueDays "ixtiyoriy"
    Boolean isActive
    DateTime createdAt
  }
  Supplier {
    String id PK
    String companyId FK
    String name
    String phone "ixtiyoriy"
    String note "ixtiyoriy"
    Boolean isActive
    DateTime createdAt
  }
  Customer |o--o{ Document : "customerId"
  Supplier |o--o{ Document : "supplierId"
  Customer |o--o{ CounterpartyLedger : "customerId"
  Supplier |o--o{ CounterpartyLedger : "supplierId"
  Customer ||--o{ CustomerBalance : "customerId"
  Supplier ||--o{ SupplierBalance : "supplierId"
  Customer ||--o{ SmsMessage : "customerId"
```

### M5 Hujjatlar

Barcha 14 operatsiya turi uchun yagona hujjat sarlavhasi va qatorlar. `reversalOfId` bekor qilishni, `relatedDocId` bog'liq hujjatlarni (xarajat → kirim, qaytarish → savdo), `sourceLineId` qaytarilgan qatorni asl savdo qatoriga bog'laydi.

```mermaid
erDiagram
  Document {
    String id PK
    String companyId FK
    DocumentType type
    String number
    DocumentStatus status
    DateTime documentDate
    String locationId FK "ixtiyoriy"
    String toLocationId FK "ixtiyoriy"
    String customerId FK "ixtiyoriy"
    String supplierId FK "ixtiyoriy"
    SaleKind saleKind "ixtiyoriy"
    Currency currency
    Decimal rate
    Decimal subtotal
    Decimal discountTotal
    String discountById FK "ixtiyoriy"
    Decimal total
    Decimal costTotal
    DateTime dueDate "ixtiyoriy"
    ExpenseKind expenseKind "ixtiyoriy"
    WriteOffReason writeOffReason "ixtiyoriy"
    String note "ixtiyoriy"
    String relatedDocId FK "ixtiyoriy"
    String reversalOfId FK, UK "ixtiyoriy"
    String createdById FK
    DateTime createdAt
  }
  DocumentLine {
    String id PK
    String companyId
    String documentId FK
    String productId FK
    LineMode mode
    Int lineGroup
    String size
    Int quantity
    Decimal listPrice
    Decimal unitPrice
    Decimal discountAmount
    String discountById FK "ixtiyoriy"
    Decimal amount
    Decimal costAmount
    String sourceLineId FK "ixtiyoriy"
    Boolean isIncoming
  }
  DocumentSequence {
    String companyId PK, FK
    DocumentType type PK
    Int year PK
    Int lastValue
  }
  DocumentLine ||--o| Batch : "sourceLineId"
  Document ||--o{ OpenPack : "documentId"
  Document ||--o{ StockMovement : "documentId"
  DocumentLine |o--o{ StockMovement : "lineId"
  Location |o--o{ Document : "locationId"
  Location |o--o{ Document : "toLocationId"
  Customer |o--o{ Document : "customerId"
  Supplier |o--o{ Document : "supplierId"
  User ||--o{ Document : "createdById"
  User |o--o{ Document : "discountById"
  Document |o--o{ Document : "relatedDocId"
  Document |o--o| Document : "reversalOfId"
  Document ||--o{ DocumentLine : "documentId"
  Product ||--o{ DocumentLine : "productId"
  User |o--o{ DocumentLine : "discountById"
  DocumentLine |o--o{ DocumentLine : "sourceLineId"
  Document ||--o{ Payment : "documentId"
  Document ||--o{ CounterpartyLedger : "documentId"
  Document |o--o| FileObject : "documentId"
  Document |o--o| ImportJob : "openingDocumentId"
```

### M6 Pul va qarz hisobi

Kassa harakatlari (to'lov usuli bo'yicha), qarz va avans harakatlari, to'lovni eng eski qarzlarga taqsimlash (muddat o'tganini aniqlash uchun) va joriy balans keshlari.

```mermaid
erDiagram
  Payment {
    String id PK
    String companyId
    String documentId FK
    PaymentMethod method
    Currency currency
    Decimal amount
    DateTime createdAt
  }
  CounterpartyLedger {
    String id PK
    String companyId
    String documentId FK
    String customerId FK "ixtiyoriy"
    String supplierId FK "ixtiyoriy"
    LedgerKind kind
    Currency currency
    Decimal amount
    DateTime dueDate "ixtiyoriy"
    Currency paidCurrency "ixtiyoriy"
    Decimal paidAmount "ixtiyoriy"
    Decimal conversionRate "ixtiyoriy"
    DateTime createdAt
  }
  DebtAllocation {
    String creditEntryId PK, FK
    String companyId
    String debitEntryId PK, FK
    Decimal amount
  }
  CustomerBalance {
    String customerId PK, FK
    Currency currency PK
    String companyId
    Decimal debt
    Decimal advance
  }
  SupplierBalance {
    String supplierId PK, FK
    Currency currency PK
    String companyId
    Decimal debt
  }
  Document ||--o{ Payment : "documentId"
  Document ||--o{ CounterpartyLedger : "documentId"
  Customer |o--o{ CounterpartyLedger : "customerId"
  Supplier |o--o{ CounterpartyLedger : "supplierId"
  CounterpartyLedger ||--o{ DebtAllocation : "creditEntryId"
  CounterpartyLedger ||--o{ DebtAllocation : "debitEntryId"
  Customer ||--o{ CustomerBalance : "customerId"
  Supplier ||--o{ SupplierBalance : "supplierId"
```

## ER: valyuta, xabarnomalar, fayllar

### M7 Valyuta kursi

Global jadval: CBU kursi har kuni, kompaniyaga bog'liq emas (FR-HIS-01). Har hujjat o'z kunidagi USD kursini `Document.rate` da saqlaydi, shuning uchun bu jadval faqat kurs manbai.

```mermaid
erDiagram
  ExchangeRate {
    DateTime date PK
    Currency currency PK
    Decimal rate
    DateTime fetchedAt
  }
```

### M8 Xabarnomalar va SMS

SMS shabloni (FR-HIS-16), yuborilgan SMS'lar Eskiz javobi bilan (ADR-009) va egasiga ilova ichidagi eslatmalar (FR-HIS-15).

```mermaid
erDiagram
  SmsTemplate {
    String companyId PK, FK
    String text
    DateTime updatedAt
  }
  SmsMessage {
    String id PK
    String companyId FK
    String customerId FK
    String phone
    String text
    SmsStatus status
    String providerMessageId "ixtiyoriy"
    String error "ixtiyoriy"
    Boolean isAuto
    DateTime createdAt
    DateTime sentAt "ixtiyoriy"
  }
  Notification {
    String id PK
    String companyId FK
    NotificationType type
    Json payload
    DateTime readAt "ixtiyoriy"
    DateTime createdAt
  }
  Customer ||--o{ SmsMessage : "customerId"
```

### M9 Fayllar va import

Fayl yozuvlari (logotip, tovar rasmi, chek PDF; fayllarning o'zi bucket'da, ADR-018) va boshlang'ich qoldiq importi (FR-TIZ-09).

```mermaid
erDiagram
  FileObject {
    String id PK
    String companyId FK
    FileKind kind
    String storageKey
    String mimeType
    Int sizeBytes
    String documentId FK, UK "ixtiyoriy"
    DateTime createdAt
  }
  ImportJob {
    String id PK
    String companyId FK
    String sourceFileId FK
    ImportStatus status
    Json summary "ixtiyoriy"
    Json errors "ixtiyoriy"
    String openingDocumentId FK, UK "ixtiyoriy"
    DateTime createdAt
  }
  FileObject |o--o| Company : "logoFileId"
  FileObject |o--o| Product : "imageFileId"
  Document |o--o| FileObject : "documentId"
  FileObject ||--o{ ImportJob : "sourceFileId"
  Document |o--o| ImportJob : "openingDocumentId"
```

## Baza darajasidagi cheklovlar

Prisma `CHECK` cheklovlari va RLS siyosatlarini ifodalay olmaydi. Ular Prisma migratsiyasidan keyin alohida SQL migratsiya bilan qo'shiladi va ER diagrammaga ta'sir qilmaydi. Ilova xato qilsa ham, ma'lumot buzilmasligi uchun eng muhim qoidalar bazada ham tekshiriladi.

| Cheklov | Jadval | Qoida | Talab |
| --- | --- | --- | --- |
| Qoldiq minusga tushmaydi | `StockFullPack`, `OpenPackItem`, `StockPiece` | `quantity >= 0` | FR-OMB-04 |
| Musbat miqdor | `DocumentLine`, `PackConfigItem`, `BatchPackItem` | `quantity > 0` | FR-KAT-03 |
| Kontragent bittadan | `CounterpartyLedger` | `customerId` va `supplierId` dan aynan bittasi to'ldirilgan | ADR-011 |
| Balanslar manfiy emas | `CustomerBalance`, `SupplierBalance` | `debt >= 0`, `advance >= 0` | FR-MIJ-06, FR-XAR-08 |
| Qadoqli tovar konfiguratsiyasi | `Product` | `unitKind = PACKED` bo'lsa, `packConfigId`, `wholesalePackPrice` va `retailUnitPrice` majburiy; `PIECE` bo'lsa, kamida bitta `ProductSize` qatori (ilova qoidasi) | FR-KAT-07 |
| Tasdiqlangan hujjat o'zgarmaydi | `Document`, `DocumentLine` va harakat jadvallari | Trigger: faqat `status` ni `POSTED → CANCELLED` ga o'zgartirishga ruxsat | ADR-011 |
| Tenant ajratish | `companyId` bor barcha jadvallar | RLS: `company_id = current_setting('app.company_id')` | ADR-005 |

**RLS ishlash tartibi:** backend har bir so'rov boshida tranzaksiya ichida `SET LOCAL app.company_id` ni foydalanuvchi tokenidagi kompaniya bilan o'rnatadi. Global jadvallar (`Permission`, `ExchangeRate`) RLS'siz.

## Kengayish imkoniyatlari

V2 va SaaS rejasidagi har bir imkoniyat mavjud jadvallarni buzmasdan qo'shiladi: ko'pi faqat ma'lumot yoki yangi jadval, birortasi ham mavjud maydon ma'nosini o'zgartirmaydi.

| Kelajakdagi imkoniyat | Bugungi tayyorgarlik | Qo'shiladigan narsa |
| --- | --- | --- |
| Ko'p do'kon va filial | `Location` jadvali, barcha qoldiq va hujjatlar joyga bog'langan | Faqat ma'lumot (yangi joy) |
| Xodimlar, rollar, ruxsatlar (V2) | `Role`, `Permission`, `UserRole`, ruxsat kodi bilan tekshiruv | Faqat ma'lumot |
| Chegirmani xodim beradi (V2) | `discountById` hujjat va qator darajasida | O'zgarish yo'q |
| SaaS: ko'p kompaniya | Har jadvalda `companyId` + RLS | Tarif va obuna jadvallari |
| Shtrix-kod (V2) | Model va o'lcham aniq ajratilgan | `ProductBarcode` jadvali (model + o'lcham + kod) |
| Inventarizatsiya (V2) | Hujjat → harakat mexanizmi | `DocumentType` ga yangi qiymat |
| Joy bo'yicha kassa, smena (V2) | `Payment` hujjatga, hujjat joyga bog'langan | `CashShift` jadvali, `Payment` ga ixtiyoriy smena maydoni |
| Telegram xabarlar (V2) | `SmsMessage` provayderdan mustaqil | Kanal maydoni yoki umumiy xabar jadvali |
| Rus tili | `Locale` enum | Enum'ga yangi qiymat |
| Boshqa valyuta | `Currency` enum, har hujjatda kurs | Enum'ga yangi qiymat |
| Oflayn rejim (V2 nomzodi) | UUID kalitlar qurilmada yaratilishi mumkin | Hujjatga takrorlanmaslik kaliti (idempotency key) |

## QA review: ma'lumotlar bazasi bosqichi

13 ta qabul ssenariysining hammasi schema bilan bajariladi. Alohida hisob-kitob tekshiruvida tannarxni yaxlitlash muammosi topildi, u texnik qarorni talab qiladi. QA davomida 3 ta kamchilik topildi va tuzatildi.

**Test ssenariylari bo'yicha tekshiruv**

| # | Ssenariy | Ishlatiladigan jadvallar | Natija |
| --- | --- | --- | --- |
| T-01 | Butun qadoq ulgurji sotuvi | `Document`, `DocumentLine`, `StockFullPack`, `StockMovement`, `Payment` | O'tdi |
| T-02 | Ko'chirish, ochish, 2 juft chakana | `TRANSFER`, `OpenPack`, `OpenPackItem`, `StockMovement` | O'tdi |
| T-03 | Yarim qadoq, xaridor tanlaydi | `DocumentLine.mode = HALF_PACK`, `lineGroup`, `OpenPack` | O'tdi |
| T-04 | Qisman to'lov, qarz | `Payment`, `CounterpartyLedger`, `CustomerBalance` | O'tdi |
| T-05 | Dollar qarzini so'mda to'lash | `CounterpartyLedger.paidCurrency`, `paidAmount`, `conversionRate` | O'tdi |
| T-06 | Ortiqcha to'lov → avans | `CounterpartyLedger.kind = ADVANCE`, `CustomerBalance.advance` | O'tdi |
| T-07 | Juft qaytarish, qarzdan ayirish | `SALE_RETURN`, `sourceLineId`, `OpenPack.origin = RETURN` | O'tdi |
| T-08 | Turli narxga almashtirish rad | `EXCHANGE`, `isIncoming` (narx tekshiruvi ilovada) | O'tdi |
| T-09 | FIFO: ikki partiya | `Batch.receivedAt` indeksi, `StockMovement.batchId` | O'tdi |
| T-10 | Ochiq qadoqni ombordan ko'chirish rad | Ilova qoidasi (FR-OMB-10) | O'tdi |
| T-11 | Qoldiqsiz sotuv rad | `CHECK quantity >= 0` + ilova tekshiruvi | O'tdi |
| T-12 | Bir vaqtda oxirgi qadoq | `SELECT ... FOR UPDATE` (ADR-016) | O'tdi |
| T-13 | Dollar partiya, so'm sotuv | `Batch.currency/rate`, `Document.rate`, `costAmount` | O'tdi, izoh aniqlashtirildi |

**QA davomida tuzatilgan kamchiliklar**

| Kamchilik | Tuzatish |
| --- | --- |
| 9 ta ichki jadvalda `companyId` yo'q edi (ADR-005 buzilgan) | Qo'shildi; endi faqat 3 global jadvalda yo'q |
| Chegirmani kim bergani saqlanmas edi (FR-SAV-07) | `discountById` hujjat va qatorga qo'shildi |
| `ImportJob.openingDocumentId` tashqi kalitsiz edi | `Document` ga FK qo'shildi, ER qayta generatsiya qilindi |
| Tannarx valyutasi noaniq edi (T-13) | Izoh: `StockMovement.unitCost` — partiya valyutasida, `DocumentLine.costAmount` — hujjat valyutasida, hujjat kursi bo'yicha |

**Tasdiqlash kerak bo'lgan masalalar**

1. **Juft tannarxini yaxlitlash — hal qilindi (2026-12-09).** Birlik tannarxi (`Batch.unitCost`, `StockMovement.unitCost`) `NUMERIC(18,4)`; barcha summalar `NUMERIC(18,2)`. ADR-015 yangilandi.
2. **Ko'rpa o'lchamlari — hal qilindi (2026-12-09).** Bitta model, o'lcham bilan: dona tovar o'lchamlari va narxlari yangi `ProductSize` jadvalida, qoldiq `StockPiece.size` bo'yicha.

**Hujjat va fayllar mosligi:** hujjatdagi ER bloklari generatsiya qilingan fayllardan o'zgarishsiz ko'chirilgan; tekshiruvchi skript fayllar bo'yicha 0 farq ko'rsatdi.
