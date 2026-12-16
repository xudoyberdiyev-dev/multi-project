import type { Notification } from '@multishop/shared/api-types';
import { arr, str } from '@multishop/shared/notifications';

export { describeNotification } from '@multishop/shared/notifications';

const TARGET: Record<Notification['type'], (n: Notification) => string> = {
  OVERDUE_DEBT: (n) => {
    const customers = arr(n.payload?.customers);
    const only = customers.length === 1 ? str(customers[0]?.customerId) : '';
    return only ? `/customers/${only}` : '/customers?sort=debt';
  },
  LOW_STOCK: () => '/stock?lowOnly=1',
  RATE_STALE: () => '/',
};

/** Eslatma bosilganda ochiladigan sahifa. */
export const notificationTarget = (n: Notification): string => TARGET[n.type](n);
