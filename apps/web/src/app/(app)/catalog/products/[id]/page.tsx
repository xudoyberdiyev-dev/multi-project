'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ErrorBox, IfCan } from '@/components/common';
import { Button, PageHeader, Spinner } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { useProduct } from '@/lib/queries';
import { ProductEditor } from '../product-editor';

export default function ProductPage() {
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const q = useProduct(id);
  return (
    <div>
      <PageHeader
        title={q.data ? q.data.name : t('catalog.productsTitle')}
        actions={
          <IfCan permission="stock.view">
            <Link href={`/stock/${id}`}>
              <Button variant="secondary">{t('stock.productStock')}</Button>
            </Link>
          </IfCan>
        }
      />
      {q.isLoading ? <Spinner label={t('common.loading')} /> : null}
      {q.error ? <ErrorBox error={q.error} onRetry={() => void q.refetch()} /> : null}
      {q.data ? <ProductEditor key={q.data.id} product={q.data} /> : null}
    </div>
  );
}
