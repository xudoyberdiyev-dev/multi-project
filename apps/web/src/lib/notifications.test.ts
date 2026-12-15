import type { Notification } from '@multishop/shared/api-types';
import { describeNotification, notificationTarget } from './notifications';

const t = (key: string, params: Record<string, string | number> = {}) =>
  `${key}${Object.keys(params).length ? JSON.stringify(params) : ''}`;
const n = (type: Notification['type'], payload: Notification['payload']): Notification => ({
  id: 'n1',
  type,
  payload,
  readAt: null,
  createdAt: '2026-12-15T04:00:00.000Z',
});

describe('notifications', () => {
  it('describes an overdue debt digest and links to the single customer', () => {
    const x = n('OVERDUE_DEBT', {
      date: '2026-12-15',
      count: 1,
      totals: [
        { currency: 'UZS', amount: '150000.00' },
        { currency: 'USD', amount: '0.00' },
      ],
      customers: [{ customerId: 'c1', name: 'Ali', currency: 'UZS', overdue: '150000.00' }],
    });
    const text = describeNotification(x, t);
    expect(text).toContain('notifications.overdueText{"count":"1"}');
    expect(text).toContain('Ali');
    expect(text).not.toContain('USD');
    expect(notificationTarget(x)).toBe('/customers/c1');
  });

  it('handles low stock, stale rate and a missing payload', () => {
    expect(notificationTarget(n('LOW_STOCK', { count: 2, items: [] }))).toBe('/stock?lowOnly=1');
    expect(describeNotification(n('RATE_STALE', null), t)).toBe('notifications.rateMissingText');
    expect(
      describeNotification(n('RATE_STALE', { rateDate: '2026-12-14', rate: '12800.00' }), t),
    ).toBe('notifications.rateStaleText{"date":"14.12.2026","rate":"12800.00"}');
    expect(notificationTarget(n('OVERDUE_DEBT', null))).toBe('/customers?sort=debt');
  });
});
