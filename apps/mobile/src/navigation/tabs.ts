import type { Me } from '@multishop/shared/api-types';
import { canAny, type Permission } from '../auth/permissions';

/** Pastki 5 tab (05-ekranlar.md, egasi 2026-12-09 da tasdiqlagan). Menyu doim ko'rinadi. */
export type TabKey = 'home' | 'sales' | 'stock' | 'customers' | 'menu';

export const TABS: { key: TabKey; permissions: Permission[] }[] = [
  { key: 'home', permissions: ['dashboard.view', 'notification.view'] },
  { key: 'sales', permissions: ['sale.view', 'sale.create'] },
  { key: 'stock', permissions: ['stock.view'] },
  { key: 'customers', permissions: ['customer.view'] },
  { key: 'menu', permissions: [] },
];

export function visibleTabs(me: Pick<Me, 'permissions'> | null | undefined): TabKey[] {
  return TABS.filter((tab) => canAny(me, tab.permissions)).map((tab) => tab.key);
}
