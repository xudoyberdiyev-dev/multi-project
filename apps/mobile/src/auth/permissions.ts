import type { Me } from '@multishop/shared/api-types';

/**
 * Ruxsat kodlari (docs/design/05-ekranlar.md, ADR-014). UI faqat yashiradi — backend har so'rovda
 * qayta tekshiradi.
 */
export type Permission =
  | 'dashboard.view'
  | 'cost.view'
  | 'catalog.view'
  | 'stock.view'
  | 'transfer.create'
  | 'pack.open'
  | 'sale.view'
  | 'sale.create'
  | 'discount.give'
  | 'customer.view'
  | 'payment.receive'
  | 'report.view'
  | 'notification.view';

export function can(
  me: Pick<Me, 'permissions'> | null | undefined,
  permission: Permission,
): boolean {
  return !!me && me.permissions.includes(permission);
}

export function canAny(
  me: Pick<Me, 'permissions'> | null | undefined,
  permissions: Permission[],
): boolean {
  return permissions.length === 0 || permissions.some((p) => can(me, p));
}
