import type * as T from '@multishop/shared/api-types';
import type { ApiClient, Query } from './client';

/**
 * Mobil ishlatadigan endpointlar (docs/web-panel.md §7 — haqiqiy shartnoma). Yo'llar `/api/v1` siz.
 * Hujjat yaratuvchi so'rovlar `Idempotency-Key` bilan (ADR-019 qoida 5).
 */
export interface PushDeviceInput {
  expoPushToken: string;
  platform: 'ios' | 'android';
  locale?: T.Locale;
}

const id = (v: string) => encodeURIComponent(v);
const q = (o: object | undefined): Query => (o ?? {}) as Query;

export function createEndpoints(api: ApiClient) {
  return {
    me: {
      get: () => api.get<T.Me>('me'),
      update: (body: T.MeUpdate) => api.patch<T.Me>('me', body),
    },
    dashboard: {
      get: () => api.get<T.Dashboard>('dashboard'),
    },
    notifications: {
      list: (query?: T.NotificationListQuery) =>
        api.get<T.Page<T.Notification>>('notifications', q(query)),
      unreadCount: () => api.get<{ count: number }>('notifications/unread-count'),
      read: (nid: string) => api.post<void>(`notifications/${id(nid)}/read`),
      readAll: () => api.post<{ updated: number }>('notifications/read-all'),
    },
    catalog: {
      products: (query?: T.ProductListQuery) => api.get<T.Page<T.Product>>('products', q(query)),
      product: (pid: string) => api.get<T.Product>(`products/${id(pid)}`),
      /** Shtrix-kod bo'yicha aniq qidiruv (Sprint 6): 404 — kod hech bir tovarda yo'q. */
      byBarcode: (code: string) => api.get<T.BarcodeLookup>(`products/barcode/${id(code)}`),
    },
    push: {
      /** Expo push tokenini ro'yxatdan o'tkazish (token bo'yicha upsert, takrorlash xavfsiz). */
      register: (body: PushDeviceInput) => api.post<unknown>('me/push-devices', body),
      unregister: (token: string) => api.request<void>('DELETE', `me/push-devices/${id(token)}`),
    },
    locations: {
      list: () => api.get<T.Location[]>('locations'),
    },
    stock: {
      list: (query?: T.StockListQuery) => api.get<T.Page<T.StockRow>>('stock', q(query)),
      product: (productId: string, locationId: string) =>
        api.get<T.ProductStock>(`stock/products/${id(productId)}`, { locationId }),
      transfer: (body: T.TransferInput, key: string) =>
        api.post<T.DocumentView>('transfers', body, { idempotencyKey: key }),
    },
    sales: {
      list: (query?: T.SaleListQuery) => api.get<T.Page<T.SaleSummary>>('sales', q(query)),
      get: (sid: string) => api.get<T.SaleView>(`sales/${id(sid)}`),
      preview: (body: T.SaleInput, signal?: AbortSignal) =>
        api.request<T.SalePreview>('POST', 'sales/preview', { body, signal }),
      create: (body: T.SaleInput, key: string) =>
        api.post<T.SaleView>('sales', body, { idempotencyKey: key }),
    },
    documents: {
      /** application/pdf: SALE, SALE_RETURN, EXCHANGE, CUSTOMER_PAYMENT. */
      receipt: (did: string, format: T.ReceiptFormat, locale?: T.Locale) =>
        api.binary(`documents/${id(did)}/receipt`, { format, locale }),
    },
    customers: {
      list: (query?: T.CustomerListQuery) => api.get<T.Page<T.Customer>>('customers', q(query)),
      get: (cid: string) => api.get<T.CustomerDetail>(`customers/${id(cid)}`),
      timeline: (cid: string, query?: T.PageQuery) =>
        api.get<T.Page<T.TimelineItem>>(`customers/${id(cid)}/timeline`, q(query)),
      payment: (body: T.CustomerPaymentInput, key: string) =>
        api.post<T.DocumentView>('customer-payments', body, { idempotencyKey: key }),
    },
    reports: {
      get: (name: T.ReportName, query: T.ReportQuery) =>
        api.get<T.Report>(`reports/${id(name)}`, q(query)),
    },
  };
}

export type Endpoints = ReturnType<typeof createEndpoints>;
