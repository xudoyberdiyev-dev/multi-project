'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { MoneyText, useDebounced } from '@/components/common';
import { DataTable, useCursorList } from '@/components/list';
import { CategorySelect, LocationSelect } from '@/components/pickers';
import { Badge, Card, Checkbox, Input, PageHeader } from '@/components/ui';
import { stockApi } from '@/lib/api/endpoints';
import type { StockRow } from '@multishop/shared/api-types';
import { useAuth } from '@/lib/auth/auth';
import { useI18n } from '@/lib/i18n';
import { productLabel, useLocations, useProductsMap } from '@/lib/queries';

/** S-30 Qoldiq ro'yxati: joy, kategoriya, qidiruv, "faqat kam qolganlar". */
export default function StockPage() {
  return (
    <Suspense>
      <StockList />
    </Suspense>
  );
}

function StockList() {
  const { t } = useI18n();
  const { can } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [locationId, setLocationId] = useState(params.get('locationId') ?? '');
  const [categoryId, setCategoryId] = useState('');
  const [query, setQuery] = useState('');
  const [lowOnly, setLowOnly] = useState(params.get('lowOnly') === '1');
  const q = useDebounced(query.trim());
  const { data: locations = [] } = useLocations();
  const list = useCursorList(['stock', locationId, categoryId, q, lowOnly], (cursor) =>
    stockApi.list({
      locationId: locationId || undefined,
      categoryId: categoryId || undefined,
      q: q || undefined,
      lowOnly: lowOnly || undefined,
      cursor,
      limit: 100,
    }),
  );
  const products = useProductsMap(list.items.map((r) => r.productId));
  const showCost = can('cost.view');

  return (
    <div>
      <PageHeader title={t('stock.title')} />
      <Card>
        <div className="mb-3 grid gap-2 sm:grid-cols-4">
          <Input
            placeholder={t('warehouse.productSearch')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <LocationSelect value={locationId} onChange={setLocationId} allowAll activeOnly={false} />
          <CategorySelect value={categoryId} onChange={setCategoryId} allowAll />
          <div className="flex items-center">
            <Checkbox label={t('stock.lowOnly')} checked={lowOnly} onChange={setLowOnly} />
          </div>
        </div>
        <DataTable<StockRow>
          rows={list.items}
          rowKey={(r) => `${r.productId}:${r.locationId}`}
          isLoading={list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          hasMore={list.hasNextPage}
          loadingMore={list.isFetchingNextPage}
          onLoadMore={() => void list.fetchNextPage()}
          onRowClick={(r) => router.push(`/stock/${r.productId}?locationId=${r.locationId}`)}
          columns={[
            {
              key: 'product',
              title: t('common.product'),
              render: (r) => (
                <span>
                  {productLabel(products.get(r.productId)) || r.productId.slice(0, 8)}
                  {r.isLow ? (
                    <span className="ml-2">
                      <Badge tone="warning">{t('stock.low')}</Badge>
                    </span>
                  ) : null}
                </span>
              ),
            },
            {
              key: 'location',
              title: t('common.location'),
              render: (r) => locations.find((l) => l.id === r.locationId)?.name ?? '—',
            },
            {
              key: 'full',
              title: t('stock.fullPacks'),
              className: 'text-right tabular-nums',
              render: (r) => r.fullPacks,
            },
            {
              key: 'open',
              title: t('stock.openPackUnits'),
              className: 'text-right tabular-nums',
              render: (r) => r.openPackUnits,
            },
            {
              key: 'pieces',
              title: t('stock.pieces'),
              className: 'text-right tabular-nums',
              render: (r) => r.pieces,
            },
            {
              key: 'total',
              title: t('stock.totalUnits'),
              className: 'text-right tabular-nums font-medium',
              render: (r) => r.totalUnits,
            },
            ...(showCost
              ? [
                  {
                    key: 'cost',
                    title: t('stock.costValue'),
                    className: 'text-right',
                    render: (r: StockRow) => <MoneyText value={r.costValue} currency="UZS" />,
                  },
                ]
              : []),
          ]}
        />
      </Card>
    </div>
  );
}
