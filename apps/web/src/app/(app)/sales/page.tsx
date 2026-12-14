'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { IfCan, MoneyText } from '@/components/common';
import { StatusBadge } from '@/components/document-view';
import { DataTable, useCursorList } from '@/components/list';
import { Button, Card, Input, PageHeader, Select } from '@/components/ui';
import { salesApi } from '@/lib/api/endpoints';
import type { SaleKind, SaleSummary } from '@/lib/api/types';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useLocations } from '@/lib/queries';

/** S-20 Savdolar ro'yxati: sana, tur bo'yicha filtr. */
export default function SalesPage() {
  const { t } = useI18n();
  const router = useRouter();
  const { data: locations = [] } = useLocations();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [saleKind, setSaleKind] = useState<SaleKind | ''>('');
  const list = useCursorList(['sales', from, to, saleKind], (cursor) =>
    salesApi.list({
      from: from || undefined,
      to: to || undefined,
      saleKind: saleKind || undefined,
      cursor,
      limit: 50,
    }),
  );
  return (
    <div>
      <PageHeader
        title={t('sales.listTitle')}
        actions={
          <IfCan permission="sale.create">
            <Link href="/sales/new">
              <Button>+ {t('sales.newTitle')}</Button>
            </Link>
          </IfCan>
        }
      />
      <Card>
        <div className="mb-3 grid gap-2 sm:grid-cols-4">
          <Input
            aria-label={t('common.from')}
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <Input
            aria-label={t('common.to')}
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
          <Select
            aria-label={t('sales.kind')}
            value={saleKind}
            onChange={(e) => setSaleKind(e.target.value as SaleKind | '')}
          >
            <option value="">{t('common.all')}</option>
            <option value="RETAIL">{t('enums.saleKind.RETAIL')}</option>
            <option value="WHOLESALE">{t('enums.saleKind.WHOLESALE')}</option>
          </Select>
        </div>
        <DataTable<SaleSummary>
          rows={list.items}
          rowKey={(s) => s.id}
          isLoading={list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          hasMore={list.hasNextPage}
          loadingMore={list.isFetchingNextPage}
          onLoadMore={() => void list.fetchNextPage()}
          onRowClick={(s) => router.push(`/sales/${s.id}`)}
          columns={[
            { key: 'number', title: t('common.number'), render: (s) => s.number },
            { key: 'date', title: t('common.date'), render: (s) => formatDate(s.documentDate) },
            {
              key: 'kind',
              title: t('sales.kind'),
              render: (s) => t(`enums.saleKind.${s.saleKind}`),
            },
            {
              key: 'location',
              title: t('common.location'),
              render: (s) => locations.find((l) => l.id === s.locationId)?.name ?? '—',
            },
            {
              key: 'status',
              title: t('common.status'),
              render: (s) => <StatusBadge status={s.status} />,
            },
            {
              key: 'total',
              title: t('common.total'),
              className: 'text-right',
              render: (s) => <MoneyText value={s.total} currency={s.currency} />,
            },
          ]}
        />
      </Card>
    </div>
  );
}
