import type { Notification } from './api-types';
import { formatDate } from './format';
import { formatNumber } from './money';

export type Payload = Record<string, unknown>;
export const arr = (v: unknown): Payload[] =>
  Array.isArray(v) ? v.filter((x): x is Payload => !!x && typeof x === 'object') : [];
export const str = (v: unknown): string =>
  typeof v === 'string' || typeof v === 'number' ? String(v) : '';

export type Translate = (key: string, params?: Record<string, string | number>) => string;

/**
 * Yig'ma eslatma matni (payload, docs/sprint-5.md): OVERDUE_DEBT — mijozlar soni, valyuta bo'yicha
 * summa va birinchi mijozlar; LOW_STOCK — tovar × joy soni va birinchi tovarlar; RATE_STALE — oxirgi
 * kurs sanasi.
 */
export function describeNotification(n: Notification, t: Translate): string {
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
