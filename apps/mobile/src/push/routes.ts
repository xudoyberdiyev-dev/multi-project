import type { TabKey } from '../navigation/tabs';

/**
 * Push `data.route` (API: apps/api/src/push/push-messages.ts) → ilova ekrani. Faqat ma'lum ekranlar va
 * to'g'ri turdagi parametrlar qabul qilinadi; tab ko'rinmasa (huquq yo'q) — Bildirishnomalar yoki hech narsa.
 */
export type PushTarget =
  | { tab: 'CustomersTab'; screen: 'CustomerDetail'; params: { id: string } }
  | { tab: 'CustomersTab'; screen: 'CustomersList'; params: { sort?: 'name' | 'debt' } }
  | { tab: 'StockTab'; screen: 'ProductStock'; params: { productId: string; locationId: string } }
  | { tab: 'StockTab'; screen: 'StockList'; params: { lowOnly?: boolean } }
  | { tab: 'HomeTab'; screen: 'Notifications'; params: undefined };

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v.length > 0 && v.length <= 100 ? v : undefined;

function parse(data: unknown): PushTarget | null {
  if (!isObj(data) || !isObj(data.route)) return null;
  const { screen } = data.route;
  const params = isObj(data.route.params) ? data.route.params : {};
  switch (screen) {
    case 'CustomerDetail': {
      const id = str(params.id);
      return id ? { tab: 'CustomersTab', screen, params: { id } } : null;
    }
    case 'CustomersList':
      return {
        tab: 'CustomersTab',
        screen,
        params: params.sort === 'debt' || params.sort === 'name' ? { sort: params.sort } : {},
      };
    case 'ProductStock': {
      const productId = str(params.productId);
      const locationId = str(params.locationId);
      return productId && locationId
        ? { tab: 'StockTab', screen, params: { productId, locationId } }
        : null;
    }
    case 'StockList':
      return {
        tab: 'StockTab',
        screen,
        params: typeof params.lowOnly === 'boolean' ? { lowOnly: params.lowOnly } : {},
      };
    case 'Notifications':
      return { tab: 'HomeTab', screen, params: undefined };
    default:
      return null;
  }
}

const TAB_KEY: Record<PushTarget['tab'], TabKey> = {
  CustomersTab: 'customers',
  StockTab: 'stock',
  HomeTab: 'home',
};

export function pushTarget(data: unknown, tabs: TabKey[]): PushTarget | null {
  const target = parse(data);
  if (target && tabs.includes(TAB_KEY[target.tab])) return target;
  // Noma'lum yoki ruxsatsiz ekran — bildirishnomalar ro'yxati (bosh sahifa ko'rinsa).
  return isObj(data) && tabs.includes('home')
    ? { tab: 'HomeTab', screen: 'Notifications', params: undefined }
    : null;
}
