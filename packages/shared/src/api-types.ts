/**
 * API turlari — yagona joy. Manba: backend DTO va mapperlari (`apps/api/src/**`), docs/sprint-1.md …
 * docs/sprint-5.md. Shakllar Sprint 5 backend kodi bilan solishtirilgan (docs/web-panel.md §7).
 */

export type Money = string;
export type Currency = 'UZS' | 'USD';
export type Locale = 'UZ_LATN' | 'UZ_CYRL';
export type LocationType = 'WAREHOUSE' | 'STORE';
export type UnitKind = 'PACKED' | 'PIECE';
export type CustomerType = 'WHOLESALE' | 'RETAIL';
export type SmsMode = 'MANUAL' | 'AUTO';
export type SaleKind = 'WHOLESALE' | 'RETAIL';
export type LineMode = 'FULL_PACK' | 'HALF_PACK' | 'UNIT' | 'PIECE';
export type PaymentMethod = 'CASH' | 'CARD' | 'CLICK_PAYME';
export type ExpenseKind = 'TRANSPORT' | 'OTHER_GOODS';
export type WriteOffReason = 'DAMAGED' | 'LOST' | 'OTHER';
export type DocumentStatus = 'POSTED' | 'CANCELLED';
export type LedgerKind = 'DEBT' | 'ADVANCE';
export type OpenPackOrigin = 'OPENED' | 'RETURN' | 'OPENING';
export type NotificationType = 'OVERDUE_DEBT' | 'LOW_STOCK' | 'RATE_STALE';
export type ImportStatus = 'VALIDATED' | 'APPLIED' | 'ROLLED_BACK' | 'FAILED';
export type DocumentType =
  | 'OPENING_BALANCE'
  | 'PURCHASE'
  | 'PURCHASE_RETURN'
  | 'TRANSFER'
  | 'PACK_OPEN'
  | 'SALE'
  | 'SALE_RETURN'
  | 'EXCHANGE'
  | 'WRITE_OFF'
  | 'CUSTOMER_PAYMENT'
  | 'SUPPLIER_PAYMENT'
  | 'DEBT_ADJUSTMENT'
  | 'EXPENSE'
  | 'REVERSAL';

export const CURRENCIES: Currency[] = ['UZS', 'USD'];
export const DOCUMENT_TYPES: DocumentType[] = [
  'OPENING_BALANCE',
  'PURCHASE',
  'PURCHASE_RETURN',
  'TRANSFER',
  'PACK_OPEN',
  'SALE',
  'SALE_RETURN',
  'EXCHANGE',
  'WRITE_OFF',
  'CUSTOMER_PAYMENT',
  'SUPPLIER_PAYMENT',
  'DEBT_ADJUSTMENT',
  'EXPENSE',
  'REVERSAL',
];
export const PAYMENT_METHODS: PaymentMethod[] = ['CASH', 'CARD', 'CLICK_PAYME'];

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface PageQuery {
  cursor?: string;
  limit?: number;
}

// ───────── Kirish ─────────
export interface Me {
  id: string;
  phone: string;
  fullName: string;
  locale: Locale;
  companyId: string;
  permissions: string[];
}
export interface MeUpdate {
  fullName?: string;
  locale?: Locale;
}

// ───────── Katalog ─────────
export interface Category {
  id: string;
  name: string;
  isActive: boolean;
}
export interface Attribute {
  id: string;
  categoryId: string;
  name: string;
  sortOrder: number;
}
export interface Brand {
  id: string;
  name: string;
}
export interface SizeQuantity {
  size: string;
  quantity: number;
}
export interface PackConfig {
  id: string;
  name: string;
  totalUnits: number;
  items: SizeQuantity[];
  inUse: boolean;
}
export interface ProductSize {
  size: string;
  wholesaleUnitPrice: Money;
  retailUnitPrice: Money;
  isActive: boolean;
}
export interface AttributeValue {
  attributeDefinitionId: string;
  value: string;
}
/** Shtrix-kod birligi (Sprint 6): PACK — to'liq qadoq, UNIT — juft yoki dona. */
export type BarcodeUnit = 'PACK' | 'UNIT';
export interface ProductBarcode {
  code: string;
  unit: BarcodeUnit;
  /** PACK — ""; UNIT — o'lcham (o'lchamsiz dona — ""). */
  size: string;
}
/** `GET /products/barcode/{code}` javobi. */
export interface BarcodeLookup {
  product: Product;
  match: ProductBarcode;
}
export interface Product {
  id: string;
  categoryId: string;
  brandId: string | null;
  packConfigId: string | null;
  imageFileId: string | null;
  article: string;
  name: string;
  color: string;
  unitKind: UnitKind;
  minStock: number | null;
  isActive: boolean;
  priceCurrency: Currency;
  wholesalePackPrice: Money | null;
  wholesaleUnitPrice: string | null;
  retailUnitPrice: Money | null;
  sizes: ProductSize[];
  attributes: AttributeValue[];
  /** Sprint 6; eski API javobida bo'lmasligi mumkin. */
  barcodes?: ProductBarcode[];
  stockUnits: number;
}
export interface ProductInput {
  categoryId: string;
  brandId?: string | null;
  packConfigId?: string | null;
  article: string;
  name: string;
  color?: string;
  unitKind: UnitKind;
  minStock?: number | null;
  isActive?: boolean;
  attributes?: AttributeValue[];
  /** PATCH da berilsa — to'liq almashtiriladi. */
  barcodes?: { code: string; unit: BarcodeUnit; size?: string }[];
}
export interface ProductPricesInput {
  priceCurrency: Currency;
  wholesalePackPrice?: Money | null;
  retailUnitPrice?: Money | null;
  sizes?: ProductSize[] | null;
}
export interface ProductListQuery extends PageQuery {
  q?: string;
  categoryId?: string;
}

export interface Location {
  id: string;
  name: string;
  type: LocationType;
  isActive: boolean;
}

// ───────── Valyuta ─────────
export interface ExchangeRate {
  date: string;
  currency: 'USD';
  rate: string;
  isStale: boolean;
}

// ───────── Qoldiq ─────────
export interface StockRow {
  productId: string;
  locationId: string;
  fullPacks: number;
  openPackUnits: number;
  pieces: number;
  totalUnits: number;
  costValue?: Money;
  isLow: boolean;
}
export interface StockListQuery extends PageQuery {
  locationId?: string;
  categoryId?: string;
  q?: string;
  lowOnly?: boolean;
}
export interface OpenPackView {
  id: string;
  batchId: string;
  origin: OpenPackOrigin;
  status: 'OPEN' | 'EMPTY';
  openedAt: string;
  items: SizeQuantity[];
}
export interface BatchView {
  id: string;
  currency: Currency;
  rate: string;
  packCost?: Money | null;
  unitsPerPack: number | null;
  unitCost?: string;
  receivedAt: string;
  packItems: SizeQuantity[];
  fullPacks: number;
}
export interface ProductStock {
  productId: string;
  locationId: string;
  fullPacks: number;
  openPacks: OpenPackView[];
  pieces: SizeQuantity[];
  batches: BatchView[];
}

// ───────── Hujjatlar ─────────
export interface PaymentLine {
  method: PaymentMethod;
  currency: Currency;
  amount: Money;
}
export interface PaymentView extends PaymentLine {
  id: string;
}
export interface DocumentLineView {
  id: string;
  productId: string;
  mode: LineMode;
  size: string;
  quantity: number;
  listPrice: Money;
  unitPrice: Money;
  discountAmount: Money;
  amount: Money;
  costAmount?: Money;
  batchId: string | null;
  /** Qaytarish/almashtirish: asl savdo (yoki almashtirish) qatori. */
  sourceLineId: string | null;
  /** Qaytarish/almashtirish: qaytgan tovar (true) yoki berilgan tovar (false). */
  isIncoming: boolean;
}
/** Hujjatdagi qarz/avans harakati (ishorali). */
export interface DocumentLedgerEntry {
  id: string;
  customerId: string | null;
  supplierId: string | null;
  kind: LedgerKind;
  currency: Currency;
  amount: Money;
  dueDate: string | null;
  paidCurrency: Currency | null;
  paidAmount: Money | null;
  conversionRate: string | null;
}
export interface RelatedDocument {
  id: string;
  type: DocumentType;
  number: string;
  status: DocumentStatus;
}
export interface DocumentSummary {
  id: string;
  type: DocumentType;
  number: string;
  status: DocumentStatus;
  documentDate: string;
  customerId: string | null;
  supplierId: string | null;
  currency: Currency;
  total: Money;
}
export interface DocumentView extends DocumentSummary {
  locationId: string | null;
  toLocationId: string | null;
  rate: string;
  subtotal: Money;
  discountTotal: Money;
  costTotal?: Money;
  expenseKind: ExpenseKind | null;
  writeOffReason: WriteOffReason | null;
  note: string | null;
  relatedDocId: string | null;
  reversalOfId: string | null;
  reversedById: string | null;
  createdById: string;
  createdAt: string;
  lines: DocumentLineView[];
  payments: PaymentView[];
  saleKind: SaleKind | null;
  /** Nasiya muddati `YYYY-MM-DD`. */
  dueDate: string | null;
  ledger: DocumentLedgerEntry[];
  /** Shu hujjatga bog'langan hujjatlar (qadoq ochish, brak va h.k.). */
  relatedDocuments: RelatedDocument[];
}
export interface DocumentListQuery extends PageQuery {
  type?: DocumentType;
  from?: string;
  to?: string;
  supplierId?: string;
}
/** GET /documents/{id}/receipt: 58/80 mm lenta yoki A4 nakladnoy. */
export type ReceiptFormat = '58' | '80' | 'a4';
export const RECEIPT_FORMATS: ReceiptFormat[] = ['80', '58', 'a4'];
/** Chek chiqariladigan hujjat turlari. */
export const RECEIPT_TYPES: DocumentType[] = [
  'SALE',
  'SALE_RETURN',
  'EXCHANGE',
  'CUSTOMER_PAYMENT',
];

export interface PurchaseLineInput {
  productId: string;
  mode: LineMode;
  quantity: number;
  unitPrice: Money;
  size?: string;
  packItems?: SizeQuantity[];
}
export interface PurchaseInput {
  supplierId: string;
  locationId: string;
  currency: Currency;
  documentDate?: string;
  lines: PurchaseLineInput[];
  payments?: PaymentLine[];
  note?: string | null;
}
export interface PackOpeningInput {
  locationId: string;
  productId: string;
  count: number;
}
export interface StockLineInput {
  productId: string;
  mode: LineMode;
  quantity: number;
  size?: string;
}
export interface TransferInput {
  locationId: string;
  toLocationId: string;
  lines: StockLineInput[];
  note?: string | null;
}
export interface WriteOffInput {
  locationId: string;
  writeOffReason: WriteOffReason;
  relatedDocId?: string | null;
  lines: StockLineInput[];
  note?: string | null;
}
export interface ExpenseInput {
  expenseKind: ExpenseKind;
  relatedDocId?: string | null;
  currency: Currency;
  total: Money;
  payments?: PaymentLine[];
  note?: string | null;
}

// ───────── Yetkazib beruvchilar ─────────
export interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  isActive: boolean;
  createdAt: string;
}
/** POST/PATCH /suppliers javobi. */
export interface SupplierDetail extends Supplier {
  balances: Array<{ currency: Currency; debt: Money }>;
}
/** GET /suppliers/{id}: kartochka (FR-XAR-11). */
export interface SupplierCard extends SupplierDetail {
  totals: Array<{
    currency: Currency;
    /** Sof kirim: kirimlar − qaytarishlar. */
    purchasesTotal: Money;
    returnsTotal: Money;
    paymentsTotal: Money;
  }>;
}
export interface SupplierInput {
  name: string;
  phone?: string | null;
  note?: string | null;
  isActive?: boolean;
  confirmDuplicate?: boolean;
}
/** POST /supplier-payments: `currency` — qaysi valyutadagi qarz; to'lov boshqa valyutada bo'lishi mumkin. */
export interface SupplierPaymentInput {
  supplierId: string;
  currency: Currency;
  payments: PaymentLine[];
  note?: string | null;
}
/** POST /purchase-returns: tovar shu yetkazib beruvchi partiyalaridan; `payments` — qaytarilgan pul. */
export interface PurchaseReturnInput {
  supplierId: string;
  locationId: string;
  relatedDocId?: string | null;
  lines: StockLineInput[];
  payments?: PaymentLine[];
  note?: string | null;
}

/** /customers/{id}/ledger va /suppliers/{id}/ledger qatori (CounterpartyLedger). */
export interface LedgerEntry {
  id: string;
  documentId: string;
  documentType: DocumentType;
  documentNumber: string;
  documentStatus: DocumentStatus;
  kind: LedgerKind;
  currency: Currency;
  /** Ishorali: + qarz/avans oshdi, − kamaydi. */
  amount: Money;
  dueDate: string | null;
  paidCurrency: Currency | null;
  paidAmount: Money | null;
  conversionRate: string | null;
  createdAt: string;
}
/** /customers/{id}/timeline va /suppliers/{id}/timeline: kontragentning barcha hujjatlari. */
export interface TimelineItem {
  documentId: string;
  type: DocumentType;
  number: string;
  status: DocumentStatus;
  documentDate: string;
  currency: Currency;
  total: Money;
  relatedDocId: string | null;
  reversalOfId: string | null;
  /** Qarz o'zgarishi (ishorali). */
  debtChange: Array<{ currency: Currency; amount: Money }>;
  /** Avans o'zgarishi (mijozda). */
  advanceChange: Array<{ currency: Currency; amount: Money }>;
  /** Kassa harakatlari (ishorali: + kirdi, − chiqdi). */
  payments: Array<{ method: PaymentMethod; currency: Currency; amount: Money }>;
  note: string | null;
}

// ───────── Mijozlar ─────────
export interface CustomerBalance {
  currency: Currency;
  debt: Money;
  advance: Money;
  /** Muddati o'tgan qism (ro'yxat va kartochkada). */
  overdueDebt?: Money;
  /** Eng eski o'tgan muddat `YYYY-MM-DD`. */
  oldestDueDate?: string | null;
}
/** Ro'yxat qatori va POST/PATCH /customers javobi (qisqa shakl). */
export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  type: CustomerType;
  note: string | null;
  smsMode: SmsMode;
  defaultDueDays: number | null;
  isActive: boolean;
  createdAt: string;
  balances: CustomerBalance[];
}
/** GET /customers/{id}: kartochka (FR-MIJ-03, -09); foyda faqat cost.view bilan. */
export interface CustomerDetail extends Customer {
  totals: Array<{ currency: Currency; salesTotal: Money; returnsTotal: Money; profit?: Money }>;
}
export interface CustomerInput {
  name: string;
  phone?: string | null;
  type: CustomerType;
  note?: string | null;
  smsMode?: SmsMode;
  defaultDueDays?: number | null;
  isActive?: boolean;
  confirmDuplicate?: boolean;
}
export interface CustomerListQuery extends PageQuery {
  q?: string;
  type?: CustomerType;
  /** `debt` — qarz kamayish tartibida (dollar qarzi oxirgi kurs bilan). */
  sort?: 'name' | 'debt';
}
/** POST /customer-payments: `currency` — qarz valyutasi, to'lov boshqa valyutada bo'lishi mumkin. */
export interface CustomerPaymentInput {
  customerId: string;
  currency: Currency;
  payments: PaymentLine[];
  note?: string | null;
}
/** POST /debt-adjustments: amount ishorali; sabab bo'lmasa 409 NOTE_REQUIRED. */
export interface DebtAdjustmentInput {
  customerId: string;
  currency: Currency;
  amount: Money;
  note: string;
  /** Musbat tuzatish uchun muddat `YYYY-MM-DD`. */
  dueDate?: string | null;
}
export type SmsStatus = 'QUEUED' | 'SENT' | 'FAILED';
export interface SmsMessage {
  id: string;
  customerId: string;
  phone: string;
  text: string;
  status: SmsStatus;
  providerMessageId: string | null;
  error: string | null;
  isAuto: boolean;
  createdAt: string;
  sentAt: string | null;
}

// ───────── Savdo ─────────
/**
 * Savdo qatori (POST /sales, /sales/preview):
 *  - FULL_PACK — `quantity` qadoq;
 *  - HALF_PACK — `items` (tanlangan o'lcham/juftlar), `quantity` berilmaydi;
 *  - UNIT — `size` dan `quantity` juft; PIECE — `size` (o'lchamsiz — ""), `quantity` dona.
 * `discount` — qator chegirmasi summasi (discount.give kerak).
 */
export interface SaleLineInput {
  productId: string;
  mode: LineMode;
  quantity?: number;
  size?: string;
  items?: SizeQuantity[];
  discount?: Money;
}
export interface SaleInput {
  saleKind: SaleKind;
  /** Berilmasa: ulgurji — faol ombor, chakana — faol do'kon. */
  locationId?: string | null;
  customerId?: string | null;
  currency: Currency;
  lines: SaleLineInput[];
  /** Butun savdo chegirmasi (summa). */
  discount?: Money;
  /** Faqat savdo valyutasida. */
  payments?: PaymentLine[];
  dueDate?: string | null;
  /** Juft sotuvida qadoq ochishga rozilik (FR-OMB-06). */
  allowPackOpening?: boolean;
  note?: string | null;
}
export interface SalePreviewLine {
  /** `lines` massividagi indeks. */
  lineIndex: number;
  productId: string;
  mode: LineMode;
  size: string;
  quantity: number;
  items: SizeQuantity[];
  listPrice: Money;
  gross: Money;
  discountAmount: Money;
  amount: Money;
  inStock: boolean;
  belowCost: boolean;
  costAmount?: Money | null;
}
export interface PackOpeningNeed {
  lineIndex: number;
  productId: string;
  mode: LineMode;
  size: string;
  packs: number;
  /** Juft sotuvida true (allowPackOpening kerak); yarim qadoqda false. */
  requiresConfirmation: boolean;
  /** Foydalanuvchida pack.open bormi (yoki tasdiq kerak emas). */
  allowed: boolean;
}
export interface StockShortage {
  lineIndex: number;
  productId: string;
  size: string;
  requested: number;
  available: number;
}
/** POST /sales/preview javobi (ADR-019 qoida 8). */
export interface SalePreview {
  saleKind: SaleKind;
  locationId: string;
  customerId: string | null;
  currency: Currency;
  rate: string;
  subtotal: Money;
  lineDiscountTotal: Money;
  saleDiscount: Money;
  discountTotal: Money;
  total: Money;
  paid: Money;
  advanceAvailable: Money;
  advanceUsed: Money;
  /** total − advanceUsed. */
  amountDue: Money;
  debt: Money;
  dueDate: string | null;
  customerRequired: boolean;
  costTotal?: Money;
  profit?: Money;
  lines: SalePreviewLine[];
  belowCostLines: number[];
  packOpenings: PackOpeningNeed[];
  shortages: StockShortage[];
  /** Tasdiqlash mumkinmi (allowPackOpening dan tashqari). */
  ok: boolean;
}
/** GET /sales qatori. */
export interface SaleSummary {
  id: string;
  number: string;
  status: DocumentStatus;
  documentDate: string;
  saleKind: SaleKind;
  locationId: string | null;
  customerId: string | null;
  customerName: string | null;
  currency: Currency;
  total: Money;
  profit?: Money;
}
export interface SaleLineView {
  id: string;
  productId: string;
  mode: LineMode;
  /** Yarim qadoq qatorlari bitta guruhda; boshqalarida 0. */
  lineGroup: number;
  size: string;
  quantity: number;
  listPrice: Money;
  unitPrice: Money;
  discountAmount: Money;
  discountById: string | null;
  amount: Money;
  costAmount?: Money;
}
/** POST /sales, GET /sales/{id}. */
export interface SaleView {
  id: string;
  type: 'SALE';
  number: string;
  status: DocumentStatus;
  documentDate: string;
  saleKind: SaleKind;
  locationId: string | null;
  customerId: string | null;
  currency: Currency;
  rate: string;
  subtotal: Money;
  discountTotal: Money;
  saleDiscount: Money;
  discountById: string | null;
  total: Money;
  costTotal?: Money;
  profit?: Money;
  paid: Money;
  advanceUsed: Money;
  debt: Money;
  dueDate: string | null;
  note: string | null;
  reversedById: string | null;
  createdById: string;
  createdAt: string;
  lines: SaleLineView[];
  payments: PaymentView[];
  packOpenings: Array<{ id: string; number: string; status: DocumentStatus }>;
  receipt: {
    company: { name: string; phone: string | null; address: string | null };
    customer: { id: string; name: string; phone: string | null } | null;
    customerBalance: { currency: Currency; debt: Money; advance: Money } | null;
  };
}
export interface SaleListQuery extends PageQuery {
  from?: string;
  to?: string;
  customerId?: string;
  saleKind?: SaleKind;
  locationId?: string;
  status?: DocumentStatus;
}
/** Qaytariladigan qator: asl savdo (yoki almashtirishda berilgan) qatori bo'yicha. */
export interface ReturnLineInput {
  sourceLineId: string;
  quantity: number;
  /** FULL_PACK qatorida berilsa — shu o'lchamdan juftlar; boshqalarida asl qator o'lchami. */
  size?: string;
  /** Brak (writeoff.create kerak): bog'langan brak hujjati yaratiladi. */
  defective?: boolean;
}
/** POST /sale-returns. */
export interface SaleReturnInput {
  saleId: string;
  lines: ReturnLineInput[];
  /** Naqd qaytarish (savdo valyutasida); qolgani qarzdan ayiriladi yoki avansga o'tadi. */
  payments?: PaymentLine[];
  /** Tovar qaytadigan joy; berilmasa — savdo joyi. */
  locationId?: string | null;
  note?: string | null;
}
/** POST /exchanges: bir xil narxdagi tovarga almashtirish (`newLines` da chegirma yo'q). */
export interface ExchangeInput {
  saleId: string;
  returnLines: ReturnLineInput[];
  newLines: SaleLineInput[];
  allowPackOpening?: boolean;
  locationId?: string | null;
  note?: string | null;
}

// ───────── Bosh sahifa, xabarnomalar ─────────
export interface Dashboard {
  date: string;
  /** Bugungi sof savdo (savdo − qaytarish); `count` — savdolar soni. */
  salesToday: Array<{ currency: Currency; total: Money; count: number }>;
  profitToday?: Array<{ currency: Currency; amount: Money }>;
  cashBalances: Array<{ method: PaymentMethod; currency: Currency; amount: Money }>;
  overdueDebts: { count: number; totals: Array<{ currency: Currency; amount: Money }> };
  lowStockCount: number;
  rate: ExchangeRate | null;
}
/**
 * Yig'ma eslatma. `payload`: OVERDUE_DEBT — `{date, count, totals[{currency, amount}], customers[]}`,
 * LOW_STOCK — `{date, count, items[]}`, RATE_STALE — `{date, rateDate, rate}`.
 */
export interface Notification {
  id: string;
  type: NotificationType;
  payload: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
}
export interface NotificationListQuery extends PageQuery {
  unreadOnly?: boolean;
}

// ───────── Hisobotlar (umumiy jadval: ustunlar + qatorlar) ─────────
export type ReportName =
  | 'sales'
  | 'stock'
  | 'movements'
  | 'product-profit'
  | 'debtors'
  | 'top-customers'
  | 'supplier-debts'
  | 'cash'
  | 'expenses';
export const REPORT_NAMES: ReportName[] = [
  'sales',
  'stock',
  'movements',
  'product-profit',
  'debtors',
  'top-customers',
  'supplier-debts',
  'cash',
  'expenses',
];
export type ReportColumnType = 'text' | 'number' | 'money' | 'date' | 'currency';
export interface ReportColumn {
  key: string;
  title: string;
  type: ReportColumnType;
}
export type ReportCell = string | number | null;
export interface Report {
  name: ReportName;
  currency: Currency;
  /** "Holat" hisobotlarida (stock, debtors, supplier-debts, cash) davr berilmasa null. */
  from: string | null;
  to: string | null;
  groupBy?: GroupBy | null;
  columns: ReportColumn[];
  rows: Array<Record<string, ReportCell>>;
  totals: Record<string, ReportCell> | null;
}
export type GroupBy = 'day' | 'week' | 'month';
export interface ReportQuery {
  /** Standart UZS. */
  currency?: Currency;
  from?: string;
  to?: string;
  locationId?: string;
  productId?: string;
  groupBy?: GroupBy;
  saleKind?: SaleKind;
  /** debtors: faqat muddati o'tganlar. */
  overdueOnly?: boolean;
  /** top-customers: `profit` faqat cost.view bilan. */
  sort?: 'volume' | 'profit';
  /** top-customers: 1..100, standart 20. */
  limit?: number;
}

// ───────── Sozlamalar ─────────
export interface Company {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  logoFileId: string | null;
  /** Imzolangan havola (1–2 soat): `/api/v1/files/{id}/content?exp&sig` yoki PUBLIC_API_URL bilan to'liq. */
  logoUrl: string | null;
}
export interface CompanyInput {
  name?: string;
  phone?: string | null;
  address?: string | null;
}
export interface SmsTemplate {
  text: string;
  /** Ruxsat etilgan o'zgaruvchilar: {name}, {debt}, {currency}, {dueDate}, {company}. */
  variables: string[];
  /** Hali saqlanmagan — standart matn. */
  isDefault: boolean;
  updatedAt: string | null;
  /** `eskiz` yoki `log` (provayder sozlanmagan — SMS faqat log'ga yoziladi). */
  provider: string;
}

// ───────── Import, audit ─────────
export interface ImportError {
  sheet: string;
  row: number;
  field: string | null;
  message: string;
}
export interface ImportSummary {
  rows: number;
  stockRows: number;
  customerRows: number;
  supplierRows: number;
  products: number;
  locations: number;
  totalUnits: number;
  fullPacks: number;
  newCustomers: number;
  newSuppliers: number;
  stockValue: Record<Currency, Money>;
  customerDebt: Record<Currency, Money>;
  customerAdvance: Record<Currency, Money>;
  supplierDebt: Record<Currency, Money>;
}
export interface ImportJob {
  id: string;
  /** Yuklashda darhol tekshiriladi: VALIDATED yoki FAILED. */
  status: ImportStatus;
  summary: ImportSummary | null;
  errors: ImportError[] | null;
  /** 50 tagacha qator, kalitlar: Bo'lim, Qator, Nomi, Tafsilot, Miqdor, Summa, Valyuta. */
  preview: Array<Record<string, string | number | null>>;
  openingDocumentId: string | null;
  sourceFileId: string;
  createdAt: string;
}
export type ImportTemplateFormat = 'xlsx' | 'csv';
export type ImportSection = 'stock' | 'customers' | 'suppliers';
export interface AuditLogEntry {
  id: string;
  userId: string | null;
  userName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  payload: unknown;
  createdAt: string;
}
export interface AuditQuery extends PageQuery {
  from?: string;
  to?: string;
  /** Aniq yoki prefiks (`document.`). */
  action?: string;
  entityType?: string;
  entityId?: string;
  userId?: string;
}
