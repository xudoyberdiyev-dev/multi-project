'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorBox, MoneyText, Num } from '@/components/common';
import { LocationSelect } from '@/components/pickers';
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Select,
  Spinner,
  Table,
  Td,
  Th,
  cx,
} from '@/components/ui';
import { reportsApi } from '@/lib/api/endpoints';
import {
  CURRENCIES,
  REPORT_NAMES,
  type Currency,
  type Report,
  type ReportColumn,
  type ReportName,
  type ReportQuery,
} from '@/lib/api/types';
import { formatDate, todayTashkent } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

/** Davr kerak bo'lmagan hisobotlar (hozirgi holat). */
const SNAPSHOT: ReportName[] = ['stock', 'debtors', 'supplier-debts', 'cash'];
const GROUPED: ReportName[] = ['sales', 'product-profit', 'expenses'];

const monthStart = () => `${todayTashkent().slice(0, 8)}01`;

/** S-70 Hisobotlar: 9 ta hisobot, valyuta (so'm/$), davr, joy, guruhlash. */
export default function ReportsPage() {
  const { t } = useI18n();
  const [name, setName] = useState<ReportName>('sales');
  const [currency, setCurrency] = useState<Currency>('UZS');
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(todayTashkent());
  const [locationId, setLocationId] = useState('');
  const [groupBy, setGroupBy] = useState<'day' | 'week' | 'month'>('day');
  const snapshot = SNAPSHOT.includes(name);
  const query: ReportQuery = {
    currency,
    ...(snapshot ? {} : { from, to }),
    ...(locationId ? { locationId } : {}),
    ...(GROUPED.includes(name) ? { groupBy } : {}),
  };
  const report = useQuery({
    queryKey: ['report', name, query],
    queryFn: () => reportsApi.get(name, query),
  });

  return (
    <div>
      <PageHeader title={t('reports.title')} />
      <div className="mb-3 flex flex-wrap gap-1">
        {REPORT_NAMES.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setName(r)}
            className={cx(
              'rounded-md border px-3 py-1.5 text-sm',
              r === name
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-300 bg-white hover:bg-slate-50',
            )}
          >
            {t(`reports.names.${r}`)}
          </button>
        ))}
      </div>
      <Card>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <Field label={t('common.currency')}>
            {() => (
              <div className="flex gap-1">
                {CURRENCIES.map((c) => (
                  <Button
                    key={c}
                    variant={c === currency ? 'primary' : 'secondary'}
                    onClick={() => setCurrency(c)}
                  >
                    {t(`enums.currencyName.${c}`)}
                  </Button>
                ))}
              </div>
            )}
          </Field>
          {!snapshot ? (
            <>
              <Field label={t('common.from')}>
                {(id) => (
                  <Input
                    id={id}
                    type="date"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                )}
              </Field>
              <Field label={t('common.to')}>
                {(id) => (
                  <Input id={id} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                )}
              </Field>
            </>
          ) : null}
          <Field label={t('common.location')}>
            {(id) => (
              <LocationSelect
                id={id}
                value={locationId}
                onChange={setLocationId}
                allowAll
                activeOnly={false}
              />
            )}
          </Field>
          {GROUPED.includes(name) ? (
            <Field label={t('reports.groupBy')}>
              {(id) => (
                <Select
                  id={id}
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as 'day' | 'week' | 'month')}
                >
                  <option value="day">{t('reports.day')}</option>
                  <option value="week">{t('reports.week')}</option>
                  <option value="month">{t('reports.month')}</option>
                </Select>
              )}
            </Field>
          ) : null}
        </div>
        {report.isLoading ? <Spinner label={t('common.loading')} /> : null}
        {report.error ? (
          <ErrorBox error={report.error} onRetry={() => void report.refetch()} />
        ) : null}
        {report.data ? <ReportTable report={report.data} /> : null}
      </Card>
    </div>
  );
}

function Cell({
  column,
  value,
  currency,
}: {
  column: ReportColumn;
  value: unknown;
  currency: Currency;
}) {
  if (value === null || value === undefined || value === '') return <>—</>;
  switch (column.type) {
    case 'money':
      return <MoneyText value={String(value)} currency={currency} />;
    case 'number':
      return <Num value={String(value)} />;
    case 'date':
      return <>{formatDate(String(value))}</>;
    default:
      return <>{String(value)}</>;
  }
}

/** Hisobot: server bergan ustunlar va qatorlar (umumiy jadval). */
function ReportTable({ report }: { report: Report }) {
  const { t } = useI18n();
  if (!report.rows.length) return <EmptyState text={t('reports.noRows')} />;
  const right = (c: ReportColumn) =>
    c.type === 'money' || c.type === 'number' ? 'text-right' : '';
  return (
    <Table>
      <thead className="bg-slate-50">
        <tr>
          {report.columns.map((c) => (
            <Th key={c.key} className={right(c)}>
              {c.title}
            </Th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {report.rows.map((row, i) => (
          <tr key={i}>
            {report.columns.map((c) => (
              <Td key={c.key} className={right(c)}>
                <Cell column={c} value={row[c.key]} currency={report.currency} />
              </Td>
            ))}
          </tr>
        ))}
      </tbody>
      {report.totals ? (
        <tfoot className="bg-slate-50 font-semibold">
          <tr>
            {report.columns.map((c, i) => (
              <Td key={c.key} className={right(c)}>
                {i === 0 && report.totals?.[c.key] === undefined ? (
                  t('reports.totals')
                ) : (
                  <Cell column={c} value={report.totals?.[c.key]} currency={report.currency} />
                )}
              </Td>
            ))}
          </tr>
        </tfoot>
      ) : null}
    </Table>
  );
}
