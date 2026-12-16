import type { Notification } from '@/lib/api/types';
import { formatDate } from '@/lib/format';
import { formatNumber } from '@/lib/money';

type Payload = Record<string, unknown>;
const arr = (v: unknown): Payload[] =>
  Array.isArray(v) ? v.filter((x): x is Payload => !!x && typeof x === 'object') : [];
const str = (v: unknown): string =>
  typeof v === 'string' || typeof v === 'number' ? String(v) : '';

const TARGET: Record<Notification['type'], (n: Notification) => string> = {
  OVERDUE_DEBT: (n) => {
    const customers = arr(n.payload?.customers);
    const only = customers.length === 1 ? str(customers[0]?.customerId) : '';
    return only ? `/customers/${only}` : '/customers?sort=debt';
  },
  LOW_STOCK: () => '/stock?lowOnly=1',
  RATE_STALE: () => '/',
};

type T = (key: string, params?: Record<string, string | number>) => string;

/**
 * Yig'ma eslatma matni (payload, docs/sprint-5.md): OVERDUE_DEBT — mijozlar soni, valyuta bo'yicha
 * summa va birinchi mijozlar; LOW_STOCK — tovar × joy soni va birinchi tovarlar; RATE_STALE — oxirgi
 * kurs sanasi.
 */
export function describeNotification(n: Notification, t: T): string {
  const p = n.payload ?? {};
  if (n.type === 'OVERDUE_DEBT') {
    const totals = arr(p.totals)
      .filter((x) => str(x.amount) && Number(x.amount) !== 0)
      .map((x) => `${formatNumber(str(x.amount))} ${t(`enums.currency.${str(x.currency)}`)}`);
    const names = arr(p.customers)
      .slice(0, 3)
      .map((c) => str(c.name))
      .filter(Boolean);
    return [
      t('notifications.overdueText', { count: str(p.count) || '0' }),
      totals.join(', '),
      names.join(', '),
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (n.type === 'LOW_STOCK') {
    const items = arr(p.items)
      .slice(0, 3)
      .map((i) => `${str(i.name)} ${str(i.article)} (${str(i.locationName)}: ${str(i.units)})`);
    return [t('notifications.lowStockText', { count: str(p.count) || '0' }), items.join(', ')]
      .filter(Boolean)
      .join(' · ');
  }
  return p.rateDate
    ? t('notifications.rateStaleText', { date: formatDate(str(p.rateDate)), rate: str(p.rate) })
    : t('notifications.rateMissingText');
}

/** Eslatma bosilganda ochiladigan sahifa. */
export const notificationTarget = (n: Notification): string => TARGET[n.type](n);
