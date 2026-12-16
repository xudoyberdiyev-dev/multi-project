'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { ConfirmDialog } from '@/components/confirm';
import { DocCreated } from '@/components/doc-result';
import { LocationSelect, ProductSearch } from '@/components/pickers';
import { Button, Card, Field, Input, PageHeader } from '@/components/ui';
import { stockApi, warehouseApi } from '@/lib/api/endpoints';
import type { DocumentView, PackOpeningInput, Product } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { productLabel, useProduct } from '@/lib/queries';
import { useDocumentSubmit } from '@/lib/use-submit';

/** S-34 Qadoqni ochish: tasdiqlash oynasida qoldiq o'zgarishi ko'rsatiladi. */
export default function PackOpenPage() {
  return (
    <Suspense>
      <PackOpenForm />
    </Suspense>
  );
}

function PackOpenForm() {
  const { t } = useI18n();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const [locationId, setLocationId] = useState(params.get('locationId') ?? '');
  const initial = useProduct(params.get('productId') ?? undefined);
  const [picked, setPicked] = useState<Product | null>(null);
  const product = picked ?? initial.data ?? null;
  const [count, setCount] = useState('1');
  const [confirm, setConfirm] = useState(false);
  const [created, setCreated] = useState<DocumentView | null>(null);
  const stock = useQuery({
    queryKey: ['product-stock', product?.id, locationId],
    queryFn: () => stockApi.product(product!.id, locationId),
    enabled: !!product && !!locationId,
  });
  const submit = useDocumentSubmit(
    (body: PackOpeningInput, key: string) => warehouseApi.packOpening(body, key),
    (doc) => {
      setConfirm(false);
      setCreated(doc);
      void queryClient.invalidateQueries();
    },
  );
  const n = Number.parseInt(count, 10);
  const full = stock.data?.fullPacks ?? 0;
  const valid =
    !!product &&
    product.unitKind === 'PACKED' &&
    !!locationId &&
    /^[1-9]\d{0,4}$/.test(count) &&
    n <= full;

  if (created) {
    return (
      <div className="max-w-3xl">
        <PageHeader title={t('warehouse.packOpenTitle')} />
        <DocCreated
          doc={created}
          onNew={() => {
            setCreated(null);
            setCount('1');
            submit.reset();
          }}
        />
      </div>
    );
  }
  return (
    <div className="max-w-2xl">
      <PageHeader title={t('warehouse.packOpenTitle')} />
      <Card>
        <div className="flex flex-col gap-3">
          <Field label={t('common.location')}>
            {(id) => <LocationSelect id={id} value={locationId} onChange={setLocationId} />}
          </Field>
          <Field label={t('common.product')}>
            {() =>
              product ? (
                <div className="flex items-center justify-between rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
                  <span>{productLabel(product)}</span>
                  <Button size="sm" variant="ghost" onClick={() => setPicked(null)}>
                    {t('common.change')}
                  </Button>
                </div>
              ) : (
                <ProductSearch locationId={locationId || undefined} onSelect={setPicked} />
              )
            }
          </Field>
          {product && locationId ? (
            <p className="text-sm text-slate-600">{t('warehouse.available', { count: full })}</p>
          ) : null}
          <Field label={t('warehouse.count')}>
            {(id) => (
              <Input
                id={id}
                className="w-28"
                inputMode="numeric"
                value={count}
                onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))}
              />
            )}
          </Field>
          <div>
            <Button onClick={() => setConfirm(true)} disabled={!valid}>
              {t('stock.openPack')}
            </Button>
          </div>
        </div>
      </Card>
      <ConfirmDialog
        open={confirm}
        title={t('warehouse.packOpenTitle')}
        busy={submit.isPending}
        error={submit.error}
        onClose={() => setConfirm(false)}
        onConfirm={() => product && submit.mutate({ locationId, productId: product.id, count: n })}
      >
        {t('warehouse.packOpenConfirm', { from: full, to: full - (n || 0), count: n || 0 })}
      </ConfirmDialog>
    </div>
  );
}
