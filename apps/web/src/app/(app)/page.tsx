'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ErrorBox, IfCan, MoneyText } from '@/components/common';
import { RateBadge } from '@/components/shell';
import { Button, Card, PageHeader, Spinner } from '@/components/ui';
import { dashboardApi } from '@/lib/api/endpoints';
import { CURRENCIES, PAYMENT_METHODS } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { isZero } from '@multishop/shared/money';

function Stat({ title, children, href }: { title: string; children: ReactNode; href?: string }) {
  const body = (
    <div className="h-full rounded-lg border border-slate-200 bg-white p-4 shadow-sm hover:border-indigo-200">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p>
      <div className="mt-2 flex flex-col gap-1 text-lg font-semibold text-slate-900">
        {children}
      </div>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

/** S-10 Bosh sahifa (GET /dashboard). */
export default function DashboardPage() {
  const { t } = useI18n();
  const q = useQuery({
    queryKey: ['dashboard'],
    queryFn: dashboardApi.get,
    refetchInterval: 60_000,
  });
  const d = q.data;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('dashboard.title')} subtitle={<RateBadge />} />

      <Card title={t('dashboard.quick')}>
        <div className="flex flex-wrap gap-2">
          <IfCan permission="sale.create">
            <Link href="/sales/new">
              <Button>{t('dashboard.quickSale')}</Button>
            </Link>
          </IfCan>
          <IfCan permission="purchase.create">
            <Link href="/warehouse/purchase">
              <Button variant="secondary">{t('dashboard.quickPurchase')}</Button>
            </Link>
          </IfCan>
          <IfCan permission="payment.receive">
            <Link href="/customers?payment=1">
              <Button variant="secondary">{t('dashboard.quickPayment')}</Button>
            </Link>
          </IfCan>
        </div>
      </Card>

      {q.isLoading ? <Spinner label={t('common.loading')} /> : null}
      {q.error ? <ErrorBox error={q.error} onRetry={() => void q.refetch()} /> : null}

      {d ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat title={t('dashboard.salesToday')} href="/sales">
            {d.salesToday.length ? (
              d.salesToday.map((s) => (
                <span key={s.currency}>
                  <MoneyText value={s.total} currency={s.currency} />
                  <span className="ml-2 text-xs font-normal text-slate-500">
                    {t('dashboard.salesCount', { count: s.count })}
                  </span>
                </span>
              ))
            ) : (
              <span className="text-sm font-normal text-slate-500">{t('dashboard.noData')}</span>
            )}
          </Stat>
          {d.profitToday ? (
            <Stat title={t('dashboard.profitToday')}>
              {d.profitToday.map((p) => (
                <MoneyText key={p.currency} value={p.amount} currency={p.currency} />
              ))}
            </Stat>
          ) : null}
          <Stat title={t('dashboard.overdue')} href="/customers?sort=debt">
            <span>{t('dashboard.overdueCount', { count: d.overdueDebts.count })}</span>
            {d.overdueDebts.totals
              .filter((x) => !isZero(x.amount))
              .map((x) => (
                <MoneyText
                  key={x.currency}
                  className="text-red-600"
                  value={x.amount}
                  currency={x.currency}
                />
              ))}
          </Stat>
          <Stat title={t('dashboard.lowStock')} href="/stock?lowOnly=1">
            <span className={d.lowStockCount ? 'text-amber-600' : undefined}>
              {t('dashboard.lowStockCount', { count: d.lowStockCount })}
            </span>
          </Stat>
        </div>
      ) : null}

      {d ? (
        <Card title={t('dashboard.cash')}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase text-slate-500">
                  <th className="py-1 pr-4">{t('common.method')}</th>
                  {CURRENCIES.map((c) => (
                    <th key={c} className="py-1 pr-4 text-right">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PAYMENT_METHODS.map((m) => (
                  <tr key={m} className="border-t border-slate-100">
                    <td className="py-1 pr-4">{t(`enums.paymentMethod.${m}`)}</td>
                    {CURRENCIES.map((c) => (
                      <td key={c} className="py-1 pr-4 text-right">
                        <MoneyText
                          value={
                            d.cashBalances.find((b) => b.method === m && b.currency === c)
                              ?.amount ?? '0'
                          }
                          currency={c}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
