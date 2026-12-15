'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { ErrorBox, IfCan, MoneyText, Num } from '@/components/common';
import { LocationSelect } from '@/components/pickers';
import {
  Button,
  Card,
  EmptyState,
  Field,
  PageHeader,
  Spinner,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { stockApi } from '@/lib/api/endpoints';
import type { SizeQuantity } from '@multishop/shared/api-types';
import { formatDate } from '@multishop/shared/format';
import { useI18n } from '@/lib/i18n';
import { productLabel, useProduct } from '@/lib/queries';

const composition = (items: SizeQuantity[]) =>
  items.map((i) => `${i.size}×${i.quantity}`).join(', ') || '—';

/** S-31 Model qoldig'i: to'liq qadoqlar, ochiq qadoqlar o'lchamlari, donalar, partiyalar (tannarx — cost.view). */
export default function ProductStockPage() {
  return (
    <Suspense>
      <ProductStockView />
    </Suspense>
  );
}

function ProductStockView() {
  const { t } = useI18n();
  const router = useRouter();
  const { productId } = useParams<{ productId: string }>();
  const params = useSearchParams();
  const locationId = params.get('locationId') ?? '';
  const product = useProduct(productId);
  const stock = useQuery({
    queryKey: ['product-stock', productId, locationId],
    queryFn: () => stockApi.product(productId, locationId),
    enabled: !!locationId,
  });
  const s = stock.data;

  return (
    <div>
      <PageHeader
        title={`${t('stock.productStock')}: ${productLabel(product.data) || ''}`}
        actions={
          locationId && product.data?.unitKind === 'PACKED' ? (
            <IfCan permission="pack.open">
              <Link href={`/warehouse/pack-open?productId=${productId}&locationId=${locationId}`}>
                <Button variant="secondary">{t('stock.openPack')}</Button>
              </Link>
            </IfCan>
          ) : null
        }
      />
      <div className="mb-4 max-w-sm">
        <Field label={t('common.location')}>
          {(id) => (
            <LocationSelect
              id={id}
              value={locationId}
              activeOnly={false}
              onChange={(v) => router.replace(`/stock/${productId}${v ? `?locationId=${v}` : ''}`)}
            />
          )}
        </Field>
      </div>
      {!locationId ? <EmptyState text={t('stock.chooseLocation')} /> : null}
      {stock.isLoading ? <Spinner label={t('common.loading')} /> : null}
      {stock.error ? <ErrorBox error={stock.error} onRetry={() => void stock.refetch()} /> : null}
      {s ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={t('stock.title')}>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <dt className="text-slate-500">{t('stock.fullPacks')}</dt>
              <dd className="font-medium">
                <Num value={s.fullPacks} />
              </dd>
              <dt className="text-slate-500">{t('stock.openPackUnits')}</dt>
              <dd className="font-medium">
                <Num
                  value={s.openPacks
                    .filter((p) => p.status === 'OPEN')
                    .reduce((n, p) => n + p.items.reduce((m, i) => m + i.quantity, 0), 0)}
                />
              </dd>
              <dt className="text-slate-500">{t('stock.pieces')}</dt>
              <dd className="font-medium">{composition(s.pieces)}</dd>
            </dl>
          </Card>
          <Card title={t('stock.openPacks')}>
            {s.openPacks.filter((p) => p.status === 'OPEN').length ? (
              <Table>
                <thead className="bg-slate-50">
                  <tr>
                    <Th>{t('stock.openedAt')}</Th>
                    <Th>{t('stock.origin')}</Th>
                    <Th>{t('stock.composition')}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {s.openPacks
                    .filter((p) => p.status === 'OPEN')
                    .map((p) => (
                      <tr key={p.id}>
                        <Td>{formatDate(p.openedAt)}</Td>
                        <Td>{t(`enums.openPackOrigin.${p.origin}`)}</Td>
                        <Td className="whitespace-normal">{composition(p.items)}</Td>
                      </tr>
                    ))}
                </tbody>
              </Table>
            ) : (
              <EmptyState text={t('stock.noOpenPacks')} />
            )}
          </Card>
          <Card title={t('stock.batches')} className="lg:col-span-2">
            {s.batches.length ? (
              <Table>
                <thead className="bg-slate-50">
                  <tr>
                    <Th>{t('stock.receivedAt')}</Th>
                    <Th>{t('stock.composition')}</Th>
                    <Th className="text-right">{t('stock.fullPacks')}</Th>
                    <Th className="text-right">{t('stock.unitsPerPack')}</Th>
                    <Th className="text-right">{t('stock.packCost')}</Th>
                    <Th className="text-right">{t('stock.unitCost')}</Th>
                    <Th className="text-right">{t('common.rate')}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {s.batches.map((b) => (
                    <tr key={b.id}>
                      <Td>{formatDate(b.receivedAt)}</Td>
                      <Td className="whitespace-normal">{composition(b.packItems)}</Td>
                      <Td className="text-right tabular-nums">{b.fullPacks}</Td>
                      <Td className="text-right tabular-nums">{b.unitsPerPack ?? '—'}</Td>
                      <Td className="text-right">
                        {b.packCost !== undefined ? (
                          <MoneyText value={b.packCost} currency={b.currency} />
                        ) : (
                          '—'
                        )}
                      </Td>
                      <Td className="text-right">
                        {b.unitCost !== undefined ? <Num value={b.unitCost} scale={4} /> : '—'}
                      </Td>
                      <Td className="text-right">
                        <Num value={b.rate} scale={2} />
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <EmptyState text={t('common.empty')} />
            )}
          </Card>
        </div>
      ) : null}
    </div>
  );
}
