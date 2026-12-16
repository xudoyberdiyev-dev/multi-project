import { postAuth } from './auth-routes';
import { api } from './browser';
import type * as T from '@multishop/shared/api-types';

/**
 * Barcha endpointlar — bitta joyda (06-api-spetsifikatsiyasi.md, docs/sprint-1..5.md).
 * Yo'llar `/api/v1` siz; brauzer ularni BFF (`/api/bff/*`) orqali chaqiradi.
 */

const id = (v: string) => encodeURIComponent(v);
type Q = Record<string, string | number | boolean | null | undefined>;
const q = (o: object | undefined): Q => (o ?? {}) as Q;

// ── Kirish (login/refresh/logout — /api/auth/* route handlerlari orqali) ──
export const authApi = {
  login: (phone: string, password: string) => postAuth('login', { phone, password }),
  logout: () => postAuth('logout', {}),
  resetRequest: (phone: string) => api().post<void>('auth/password-reset/request', { phone }),
  resetConfirm: (phone: string, code: string, newPassword: string) =>
    api().post<void>('auth/password-reset/confirm', { phone, code, newPassword }),
};

export const meApi = {
  get: () => api().get<T.Me>('me'),
  update: (body: T.MeUpdate) => api().patch<T.Me>('me', body),
  changePassword: (oldPassword: string, newPassword: string) =>
    api().post<void>('me/password', { oldPassword, newPassword }),
};

// ── Bosh sahifa ──
export const dashboardApi = {
  get: () => api().get<T.Dashboard>('dashboard'),
  rate: () => api().get<T.ExchangeRate>('exchange-rates/latest'),
};

export const notificationsApi = {
  list: (query?: T.NotificationListQuery) =>
    api().get<T.Page<T.Notification>>('notifications', q(query)),
  unreadCount: () => api().get<{ count: number }>('notifications/unread-count'),
  /** 204. */
  read: (nid: string) => api().post<void>(`notifications/${id(nid)}/read`),
  readAll: () => api().post<{ updated: number }>('notifications/read-all'),
};

// ── Katalog ──
export const catalogApi = {
  categories: () => api().get<T.Category[]>('categories'),
  createCategory: (body: { name: string; isActive?: boolean }) =>
    api().post<T.Category>('categories', body),
  updateCategory: (cid: string, body: { name?: string; isActive?: boolean }) =>
    api().patch<T.Category>(`categories/${id(cid)}`, body),
  attributes: (cid: string) => api().get<T.Attribute[]>(`categories/${id(cid)}/attributes`),
  createAttribute: (cid: string, body: { name: string; sortOrder?: number }) =>
    api().post<T.Attribute>(`categories/${id(cid)}/attributes`, body),
  updateAttribute: (aid: string, body: { name?: string; sortOrder?: number }) =>
    api().patch<T.Attribute>(`attributes/${id(aid)}`, body),
  brands: () => api().get<T.Brand[]>('brands'),
  createBrand: (name: string) => api().post<T.Brand>('brands', { name }),
  updateBrand: (bid: string, name: string) => api().patch<T.Brand>(`brands/${id(bid)}`, { name }),
  packConfigs: () => api().get<T.PackConfig[]>('pack-configs'),
  createPackConfig: (body: { name: string; items: T.SizeQuantity[] }) =>
    api().post<T.PackConfig>('pack-configs', body),
  updatePackConfig: (pid: string, body: { name?: string; items?: T.SizeQuantity[] }) =>
    api().patch<T.PackConfig>(`pack-configs/${id(pid)}`, body),
  products: (query?: T.ProductListQuery) => api().get<T.Page<T.Product>>('products', q(query)),
  product: (pid: string) => api().get<T.Product>(`products/${id(pid)}`),
  /** Sprint 6: aniq qidiruv; 404 — topilmadi, 400 — kod noto'g'ri. */
  productByBarcode: (code: string) => api().get<T.BarcodeLookup>(`products/barcode/${id(code)}`),
  createProduct: (body: T.ProductInput) => api().post<T.Product>('products', body),
  updateProduct: (pid: string, body: Partial<T.ProductInput>) =>
    api().patch<T.Product>(`products/${id(pid)}`, body),
  setPrices: (pid: string, body: T.ProductPricesInput) =>
    api().put<T.Product>(`products/${id(pid)}/prices`, body),
  /** multipart `file` (PNG/JPEG/WebP, ≤ 5 MB); javob — `imageFileId` bilan tovar. */
  uploadImage: (pid: string, file: File) => {
    const form = new FormData();
    form.set('file', file);
    return api().request<T.Product>('PUT', `products/${id(pid)}/image`, { form });
  },
};

export const locationsApi = {
  list: () => api().get<T.Location[]>('locations'),
  create: (body: { name: string; type: T.LocationType; isActive?: boolean }) =>
    api().post<T.Location>('locations', body),
  update: (lid: string, body: { name?: string; type?: T.LocationType; isActive?: boolean }) =>
    api().patch<T.Location>(`locations/${id(lid)}`, body),
};

// ── Ombor ──
export const stockApi = {
  list: (query?: T.StockListQuery) => api().get<T.Page<T.StockRow>>('stock', q(query)),
  product: (productId: string, locationId: string) =>
    api().get<T.ProductStock>(`stock/products/${id(productId)}`, { locationId }),
};

export const warehouseApi = {
  purchase: (body: T.PurchaseInput, key: string) =>
    api().post<T.DocumentView>('purchases', body, { idempotencyKey: key }),
  packOpening: (body: T.PackOpeningInput, key: string) =>
    api().post<T.DocumentView>('pack-openings', body, { idempotencyKey: key }),
  transfer: (body: T.TransferInput, key: string) =>
    api().post<T.DocumentView>('transfers', body, { idempotencyKey: key }),
  writeOff: (body: T.WriteOffInput, key: string) =>
    api().post<T.DocumentView>('write-offs', body, { idempotencyKey: key }),
  expense: (body: T.ExpenseInput, key: string) =>
    api().post<T.DocumentView>('expenses', body, { idempotencyKey: key }),
  purchaseReturn: (body: T.PurchaseReturnInput, key: string) =>
    api().post<T.DocumentView>('purchase-returns', body, { idempotencyKey: key }),
};

export const documentsApi = {
  list: (query?: T.DocumentListQuery) =>
    api().get<T.Page<T.DocumentSummary>>('documents', q(query)),
  get: (did: string) => api().get<T.DocumentView>(`documents/${id(did)}`),
  cancel: (did: string, note: string, key: string) =>
    api().post<T.DocumentView>(`documents/${id(did)}/cancel`, { note }, { idempotencyKey: key }),
  /** application/pdf: savdo, qaytarish, almashtirish, mijoz to'lovi. */
  receipt: (did: string, format: T.ReceiptFormat = '80', locale?: T.Locale) =>
    api().request<Blob>('GET', `documents/${id(did)}/receipt`, {
      raw: true,
      query: { format, locale },
    }),
};

// ── Savdo ──
export const salesApi = {
  list: (query?: T.SaleListQuery) => api().get<T.Page<T.SaleSummary>>('sales', q(query)),
  get: (sid: string) => api().get<T.SaleView>(`sales/${id(sid)}`),
  preview: (body: T.SaleInput, signal?: AbortSignal) =>
    api().request<T.SalePreview>('POST', 'sales/preview', { body, signal }),
  create: (body: T.SaleInput, key: string) =>
    api().post<T.SaleView>('sales', body, { idempotencyKey: key }),
  saleReturn: (body: T.SaleReturnInput, key: string) =>
    api().post<T.DocumentView>('sale-returns', body, { idempotencyKey: key }),
  exchange: (body: T.ExchangeInput, key: string) =>
    api().post<T.DocumentView>('exchanges', body, { idempotencyKey: key }),
};

// ── Mijozlar ──
export const customersApi = {
  list: (query?: T.CustomerListQuery) => api().get<T.Page<T.Customer>>('customers', q(query)),
  get: (cid: string) => api().get<T.CustomerDetail>(`customers/${id(cid)}`),
  /** Qisqa shakl (`totals` siz) — kartochkani qayta o'qing. */
  create: (body: T.CustomerInput) => api().post<T.Customer>('customers', body),
  update: (cid: string, body: Partial<T.CustomerInput>) =>
    api().patch<T.Customer>(`customers/${id(cid)}`, body),
  ledger: (cid: string, query?: T.PageQuery) =>
    api().get<T.Page<T.LedgerEntry>>(`customers/${id(cid)}/ledger`, q(query)),
  /** Barcha hujjatlar lentasi (naqd savdo ham) — FR-MIJ-09. */
  timeline: (cid: string, query?: T.PageQuery) =>
    api().get<T.Page<T.TimelineItem>>(`customers/${id(cid)}/timeline`, q(query)),
  payment: (body: T.CustomerPaymentInput, key: string) =>
    api().post<T.DocumentView>('customer-payments', body, { idempotencyKey: key }),
  adjustDebt: (body: T.DebtAdjustmentInput, key: string) =>
    api().post<T.DocumentView>('debt-adjustments', body, { idempotencyKey: key }),
  /** Qarzi bor har valyuta uchun bitta SMS (yoki faqat `currency`). */
  sendSms: (cid: string, currency?: T.Currency) =>
    api().post<T.SmsMessage[]>(`customers/${id(cid)}/sms`, currency ? { currency } : {}),
  smsHistory: (cid: string, query?: T.PageQuery) =>
    api().get<T.Page<T.SmsMessage>>(`customers/${id(cid)}/sms`, q(query)),
};

// ── Yetkazib beruvchilar ──
export const suppliersApi = {
  list: (query?: T.PageQuery & { q?: string }) =>
    api().get<T.Page<T.Supplier>>('suppliers', q(query)),
  get: (sid: string) => api().get<T.SupplierCard>(`suppliers/${id(sid)}`),
  create: (body: T.SupplierInput) => api().post<T.SupplierDetail>('suppliers', body),
  update: (sid: string, body: Partial<T.SupplierInput>) =>
    api().patch<T.SupplierDetail>(`suppliers/${id(sid)}`, body),
  ledger: (sid: string, query?: T.PageQuery) =>
    api().get<T.Page<T.LedgerEntry>>(`suppliers/${id(sid)}/ledger`, q(query)),
  timeline: (sid: string, query?: T.PageQuery) =>
    api().get<T.Page<T.TimelineItem>>(`suppliers/${id(sid)}/timeline`, q(query)),
  payment: (body: T.SupplierPaymentInput, key: string) =>
    api().post<T.DocumentView>('supplier-payments', body, { idempotencyKey: key }),
};

// ── Hisobotlar, sozlamalar, import, audit ──
export const reportsApi = {
  get: (name: T.ReportName, query: T.ReportQuery) =>
    api().get<T.Report>(`reports/${id(name)}`, q(query)),
};

export const settingsApi = {
  company: () => api().get<T.Company>('company'),
  updateCompany: (body: T.CompanyInput) => api().patch<T.Company>('company', body),
  uploadLogo: (file: File) => {
    const form = new FormData();
    form.set('file', file);
    return api().request<T.Company>('PUT', 'company/logo', { form });
  },
  smsTemplate: () => api().get<T.SmsTemplate>('settings/sms-template'),
  saveSmsTemplate: (text: string) => api().put<T.SmsTemplate>('settings/sms-template', { text }),
};

export const importsApi = {
  list: (query?: T.PageQuery) => api().get<T.Page<T.ImportJob>>('imports', q(query)),
  /** Shablon fayli (xlsx — uchala bo'lim, csv — bitta bo'lim). */
  template: (format: T.ImportTemplateFormat, section?: T.ImportSection) =>
    api().request<Blob>('GET', 'imports/template', {
      raw: true,
      query: { format, section: format === 'csv' ? section : undefined },
    }),
  upload: (file: File) => {
    const form = new FormData();
    form.set('file', file);
    return api().request<T.ImportJob>('POST', 'imports', { form });
  },
  get: (iid: string) => api().get<T.ImportJob>(`imports/${id(iid)}`),
  apply: (iid: string, key: string) =>
    api().post<T.ImportJob>(`imports/${id(iid)}/apply`, {}, { idempotencyKey: key }),
  rollback: (iid: string, key: string) =>
    api().post<T.ImportJob>(`imports/${id(iid)}/rollback`, {}, { idempotencyKey: key }),
};

export const auditApi = {
  list: (query?: T.AuditQuery) => api().get<T.Page<T.AuditLogEntry>>('audit-logs', q(query)),
};
