/**
 * API turlari — yagona joy (docs/design/06-api-spetsifikatsiyasi.md, docs/sprint-1.md, docs/sprint-2.md,
 * apps/api/src/** DTO lari).
 *
 * `@assumed` belgisi — backend hali yozilmagan (Sprint 3–5) endpointlar uchun shakl
 * spetsifikatsiya va 04-modullar-va-db.md maydon nomlari bo'yicha taxmin qilingan.
 * Backend tayyor bo'lgach, faqat shu fayl va `endpoints.ts` moslashtiriladi.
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
export type ImportStatus = 'UPLOADED' | 'VALIDATED' | 'APPLIED' | 'ROLLED_BACK' | 'FAILED';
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
  /** @assumed Sprint 3: yarim qadoq qatorlari guruhi. */
  lineGroup?: number;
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
  /** @assumed Sprint 3: savdo hujjatida. */
  saleKind?: SaleKind | null;
  /** @assumed Sprint 3: nasiya muddati. */
  dueDate?: string | null;
}
export interface DocumentListQuery extends PageQuery {
  type?: DocumentType;
  from?: string;
  to?: string;
  supplierId?: string;
}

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
export interface SupplierDetail extends Supplier {
  balances: Array<{ currency: Currency; debt: Money }>;
}
export interface SupplierInput {
  name: string;
  phone?: string | null;
  note?: string | null;
  isActive?: boolean;
  confirmDuplicate?: boolean;
}
/** @assumed Sprint 4: POST /supplier-payments (hujjat valyutasi + to'lovlar, kirim kabi). */
export interface SupplierPaymentInput {
  supplierId: string;
  currency: Currency;
  payments: PaymentLine[];
  note?: string | null;
}
/** @assumed Sprint 4: POST /purchase-returns (ko'chirish qatorlari kabi). */
export interface PurchaseReturnInput {
  supplierId: string;
  locationId: string;
  relatedDocId?: string | null;
  lines: StockLineInput[];
  note?: string | null;
}

/** @assumed Sprint 4: /customers/{id}/ledger va /suppliers/{id}/ledger qatori (CounterpartyLedger). */
export interface LedgerEntry {
  id: string;
  documentId: string;
  documentType: DocumentType;
  documentNumber: string;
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

// ───────── Mijozlar (Sprint 4, @assumed) ─────────
/** @assumed */
export interface CustomerBalance {
  currency: Currency;
  debt: Money;
  advance: Money;
  /** @assumed muddati o'tgan qism. */
  overdueDebt?: Money;
}
/** @assumed */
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
/** @assumed FR-MIJ-09: jami xarid va foyda (foyda faqat cost.view bilan). */
export interface CustomerDetail extends Customer {
  totals: Array<{ currency: Currency; salesTotal: Money; profit?: Money }>;
}
/** @assumed */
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
/** @assumed */
export interface CustomerListQuery extends PageQuery {
  q?: string;
  type?: CustomerType;
  /** Qarz bo'yicha saralash. */
  sort?: 'name' | 'debt';
}
/** @assumed POST /customer-payments: `currency` — qarz valyutasi, to'lov boshqa valyutada bo'lishi mumkin. */
export interface CustomerPaymentInput {
  customerId: string;
  currency: Currency;
  payments: PaymentLine[];
  note?: string | null;
}
/** @assumed POST /debt-adjustments: amount ishorali (+ qarz oshadi, − kamayadi). */
export interface DebtAdjustmentInput {
  customerId: string;
  currency: Currency;
  amount: Money;
  note: string;
}

// ───────── Savdo (Sprint 3, @assumed) ─────────
/** @assumed Savdo qatori. HALF_PACK — har o'lcham alohida qator, bir xil `lineGroup`. */
export interface SaleLineInput {
  productId: string;
  mode: LineMode;
  quantity: number;
  size?: string;
  lineGroup?: number;
  /** Qator chegirmasi (butun qator uchun summa), discount.give kerak. */
  discountAmount?: Money;
}
/** @assumed POST /sales/preview va POST /sales so'rovi. */
export interface SaleInput {
  saleKind: SaleKind;
  locationId: string;
  customerId?: string | null;
  currency: Currency;
  lines: SaleLineInput[];
  /** Butun savdoga chegirma (summa). */
  discountTotal?: Money;
  payments: PaymentLine[];
  dueDate?: string | null;
  note?: string | null;
  /** Kerakli qadoqlarni ochishga rozilik (FR-OMB-06). */
  confirmPackOpen?: boolean;
}
/** @assumed */
export interface SalePreviewLine {
  lineIndex: number;
  productId: string;
  mode: LineMode;
  size: string;
  quantity: number;
  listPrice: Money;
  unitPrice: Money;
  discountAmount: Money;
  amount: Money;
  belowCost: boolean;
}
/** @assumed */
export interface PackOpeningNeed {
  productId: string;
  count: number;
  sizes?: string[];
}
/** @assumed */
export interface StockShortage {
  lineIndex: number;
  productId: string;
  size: string;
  requested: number;
  available: number;
}
/** @assumed POST /sales/preview javobi (ADR-019 qoida 8). */
export interface SalePreview {
  currency: Currency;
  rate: string;
  subtotal: Money;
  discountTotal: Money;
  total: Money;
  lines: SalePreviewLine[];
  /** Mijozning shu valyutadagi avansi va savdoda ishlatiladigan qismi. */
  advanceAvailable: Money;
  advanceUsed: Money;
  paid: Money;
  debt: Money;
  belowCost: boolean;
  packOpenings: PackOpeningNeed[];
  shortages: StockShortage[];
}
/** @assumed GET /sales qatori. */
export interface SaleSummary extends DocumentSummary {
  saleKind: SaleKind;
  locationId: string | null;
}
/** @assumed */
export interface SaleListQuery extends PageQuery {
  from?: string;
  to?: string;
  customerId?: string;
  saleKind?: SaleKind;
}
/** @assumed POST /sale-returns: asl savdo qatorlari bo'yicha qaytarish. */
export interface SaleReturnInput {
  saleId: string;
  lines: Array<{ sourceLineId: string; quantity: number; size?: string }>;
  /** Pulni qaytarish (ixtiyoriy); qolgani qarzdan ayiriladi yoki avansga o'tadi (FR-QAY-05). */
  payments?: PaymentLine[];
  note?: string | null;
}
/** @assumed POST /exchanges: bir xil narxdagi tovarga almashtirish. */
export interface ExchangeInput {
  saleId: string;
  returnLines: Array<{ sourceLineId: string; quantity: number; size?: string }>;
  newLines: SaleLineInput[];
  note?: string | null;
}

// ───────── Bosh sahifa, xabarnomalar (Sprint 5, @assumed) ─────────
/** @assumed GET /dashboard. */
export interface Dashboard {
  date: string;
  salesToday: Array<{ currency: Currency; total: Money; count: number }>;
  profitToday?: Array<{ currency: Currency; amount: Money }>;
  cashBalances: Array<{ method: PaymentMethod; currency: Currency; amount: Money }>;
  overdueDebts: { count: number; totals: Array<{ currency: Currency; amount: Money }> };
  lowStockCount: number;
  rate: ExchangeRate | null;
}
/** @assumed */
export interface Notification {
  id: string;
  type: NotificationType;
  payload: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

// ───────── Hisobotlar (@assumed: ustunlar + qatorlar, 06-spetsifikatsiya "kelajak xavflari") ─────────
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
/** @assumed */
export interface ReportColumn {
  key: string;
  title: string;
  type: ReportColumnType;
}
/** @assumed */
export interface Report {
  name: ReportName;
  currency: Currency;
  from?: string | null;
  to?: string | null;
  columns: ReportColumn[];
  rows: Array<Record<string, string | number | null>>;
  totals?: Record<string, string | number | null> | null;
}
/** @assumed */
export interface ReportQuery {
  currency: Currency;
  from?: string;
  to?: string;
  locationId?: string;
  groupBy?: 'day' | 'week' | 'month';
  saleKind?: SaleKind;
}

// ───────── Sozlamalar (Sprint 5, @assumed) ─────────
/** @assumed */
export interface Company {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  logoFileId: string | null;
  /** @assumed vaqtinchalik yuklab olish havolasi. */
  logoUrl?: string | null;
}
export interface CompanyInput {
  name?: string;
  phone?: string | null;
  address?: string | null;
}
/** @assumed */
export interface SmsTemplate {
  text: string;
  /** @assumed ruxsat etilgan o'zgaruvchilar, masalan {name}, {debt}. */
  variables?: string[];
  updatedAt?: string | null;
}

// ───────── Import, audit (Sprint 5, @assumed) ─────────
/** @assumed */
export interface ImportError {
  row: number;
  field?: string | null;
  message: string;
}
/** @assumed */
export interface ImportJob {
  id: string;
  status: ImportStatus;
  summary: {
    rows?: number;
    products?: number;
    totalUnits?: number;
    locations?: number;
    [key: string]: unknown;
  } | null;
  errors: ImportError[] | null;
  /** @assumed oldindan ko'rish uchun birinchi qatorlar. */
  preview?: Array<Record<string, string | number | null>>;
  openingDocumentId: string | null;
  createdAt: string;
}
/** @assumed */
export interface AuditLogEntry {
  id: string;
  userId: string | null;
  userName?: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  payload: unknown;
  createdAt: string;
}
/** @assumed */
export interface AuditQuery extends PageQuery {
  from?: string;
  to?: string;
  action?: string;
  entityType?: string;
}
