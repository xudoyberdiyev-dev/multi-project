'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { IfCan, MoneyText, useDebounced } from '@/components/common';
import { DataTable, useCursorList } from '@/components/list';
import { CategorySelect } from '@/components/pickers';
import { Badge, Button, Card, Input, PageHeader } from '@/components/ui';
import { catalogApi } from '@/lib/api/endpoints';
import { lookupOrNull } from '@/lib/barcodes';
import { validateBarcode } from '@multishop/shared/barcode';
import type { Product } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { useBrands, useCategories } from '@/lib/queries';

/**
 * S-60 Modellar ro'yxati: qidiruv (nom, artikul, brend, shtrix-kod), kategoriya filtri. Skaner
 * kodni yozib Enter bosadi — kod tovarda bo'lsa uning kartochkasi ochiladi.
 */
export default function ProductsPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const q = useDebounced(query.trim());
  const { data: categories = [] } = useCategories();
  const { data: brands = [] } = useBrands();
  const list = useCursorList(['products', q, categoryId], (cursor) =>
    catalogApi.products({
      q: q || undefined,
      categoryId: categoryId || undefined,
      cursor,
      limit: 50,
    }),
  );

  return (
    <div>
      <PageHeader
        title={t('catalog.productsTitle')}
        actions={
          <IfCan permission="catalog.manage">
            <Link href="/catalog/products/new">
              <Button>+ {t('catalog.newProduct')}</Button>
            </Link>
          </IfCan>
        }
      />
      <Card>
        <div className="mb-3 grid gap-2 sm:grid-cols-3">
          <Input
            placeholder={t('warehouse.productSearch')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || !validateBarcode(query).ok) return;
              e.preventDefault();
              void lookupOrNull(query, catalogApi.productByBarcode)
                .then((found) => {
                  if (found) router.push(`/catalog/products/${found.product.id}`);
                })
                .catch(() => undefined);
            }}
          />
          <CategorySelect value={categoryId} onChange={setCategoryId} allowAll />
        </div>
        <DataTable<Product>
          rows={list.items}
          rowKey={(p) => p.id}
          isLoading={list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          hasMore={list.hasNextPage}
          loadingMore={list.isFetchingNextPage}
          onLoadMore={() => void list.fetchNextPage()}
          onRowClick={(p) => router.push(`/catalog/products/${p.id}`)}
          columns={[
            { key: 'article', title: t('catalog.article'), render: (p) => p.article },
            {
              key: 'name',
              title: t('common.name'),
              render: (p) => (
                <span>
                  {p.name}
                  {!p.isActive ? (
                    <span className="ml-2">
                      <Badge tone="danger">{t('catalog.notForSale')}</Badge>
                    </span>
                  ) : null}
                </span>
              ),
            },
            { key: 'color', title: t('catalog.color'), render: (p) => p.color || '—' },
            {
              key: 'category',
              title: t('catalog.category'),
              render: (p) => categories.find((c) => c.id === p.categoryId)?.name ?? '—',
            },
            {
              key: 'brand',
              title: t('catalog.brand'),
              render: (p) => brands.find((b) => b.id === p.brandId)?.name ?? '—',
            },
            {
              key: 'kind',
              title: t('catalog.unitKind'),
              render: (p) => t(`enums.unitKind.${p.unitKind}`),
            },
            {
              key: 'wholesale',
              title: t('catalog.wholesalePackPrice'),
              className: 'text-right',
              render: (p) =>
                p.unitKind === 'PACKED' ? (
                  <MoneyText value={p.wholesalePackPrice} currency={p.priceCurrency} />
                ) : (
                  <MoneyText value={p.sizes[0]?.wholesaleUnitPrice} currency={p.priceCurrency} />
                ),
            },
            {
              key: 'retail',
              title: t('catalog.retailUnitPrice'),
              className: 'text-right',
              render: (p) => (
                <MoneyText
                  value={p.unitKind === 'PACKED' ? p.retailUnitPrice : p.sizes[0]?.retailUnitPrice}
                  currency={p.priceCurrency}
                />
              ),
            },
            {
              key: 'stock',
              title: t('catalog.stockUnits'),
              className: 'text-right tabular-nums',
              render: (p) => p.stockUnits,
            },
          ]}
        />
      </Card>
    </div>
  );
}
