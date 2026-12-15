'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorBox, MoneyText, Num } from '@/components/common';
import { LocationSelect, ProductSearch } from '@/components/pickers';
import {
  Button,
  Card,
  Checkbox,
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
  type GroupBy,
  type Product,
  type Report,
  type ReportColumn,
  type ReportName,
  type SaleKind,
} from '@multishop/shared/api-types';
import { useAuth } from '@/lib/auth/auth';
import { formatDate, todayTashkent } from '@multishop/shared/format';
import { useI18n } from '@/lib/i18n';
import { productLabel } from '@/lib/queries';
import { DEFAULT_GROUP, FILTERS, buildReportQuery, type Filter } from '@multishop/shared/reports';

const monthStart = () => `${todayTashkent().slice(0, 8)}01`;

/** S-70 Hisobotlar: 9 ta hisobot, valyuta (so'm/$), davr, joy, tovar, guruhlash va boshqalar. */
export default function ReportsPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const [name, setName] = useState<ReportName>('sales');
  const [currency, setCurrency] = useState<Currency>('UZS');
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(todayTashkent());
  const [locationId, setLocationId] = useState('');
  const [product, setProduct] = useState<Product | null>(null);
  const [saleKind, setSaleKind] = useState<SaleKind | ''>('');
  const [groupBy, setGroupBy] = useState<GroupBy | ''>('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sort, setSort] = useState<'volume' | 'profit'>('volume');
  const [limit, setLimit] = useState('20');
  const has = (x: Filter) => FILTERS[name].includes(x);
  const query = buildReportQuery(name, {
    currency,
    from,
    to,
    locationId,
    productId: product?.id ?? '',
    saleKind,
    groupBy,
    overdueOnly,
    sort,
    limit,
  });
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
            onClick={() => {
              setName(r);
              setGroupBy('');
            }}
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
          {has('period') ? (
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
          {has('location') ? (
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
          ) : null}
          {has('saleKind') ? (
            <Field label={t('sales.kind')}>
              {(id) => (
                <Select
                  id={id}
                  value={saleKind}
                  onChange={(e) => setSaleKind(e.target.value as SaleKind | '')}
                >
                  <option value="">{t('common.all')}</option>
                  <option value="RETAIL">{t('enums.saleKind.RETAIL')}</option>
                  <option value="WHOLESALE">{t('enums.saleKind.WHOLESALE')}</option>
                </Select>
              )}
            </Field>
          ) : null}
          {has('groupBy') ? (
            <Field label={t('reports.groupBy')}>
              {(id) => (
                <Select
                  id={id}
                  value={groupBy || DEFAULT_GROUP[name] || 'day'}
                  onChange={(e) => setGroupBy(e.target.value as GroupBy)}
                >
                  <option value="day">{t('reports.day')}</option>
                  <option value="week">{t('reports.week')}</option>
                  <option value="month">{t('reports.month')}</option>
                </Select>
              )}
            </Field>
          ) : null}
          {has('top') ? (
            <>
              <Field label={t('reports.sort')}>
                {(id) => (
                  <Select
                    id={id}
                    value={sort}
                    onChange={(e) => setSort(e.target.value as 'volume' | 'profit')}
                  >
                    <option value="volume">{t('reports.sortVolume')}</option>
                    {can('cost.view') ? (
                      <option value="profit">{t('reports.sortProfit')}</option>
                    ) : null}
                  </Select>
                )}
              </Field>
              <Field label={t('reports.limit')}>
                {(id) => (
                  <Input
                    id={id}
                    className="w-20"
                    inputMode="numeric"
                    value={limit}
                    onChange={(e) => setLimit(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  />
                )}
              </Field>
            </>
          ) : null}
          {has('overdueOnly') ? (
            <Checkbox
              label={t('reports.overdueOnly')}
              checked={overdueOnly}
              onChange={setOverdueOnly}
            />
          ) : null}
        </div>
        {has('product') ? (
          <div className="mb-4 max-w-md">
            <Field label={t('common.product')}>
              {() =>
                product ? (
                  <div className="flex items-center gap-2 text-sm">
                    <span>{productLabel(product)}</span>
                    <Button size="sm" variant="ghost" onClick={() => setProduct(null)}>
                      ✕
                    </Button>
                  </div>
                ) : (
                  <ProductSearch onSelect={setProduct} />
                )
              }
            </Field>
          </div>
        ) : null}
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
