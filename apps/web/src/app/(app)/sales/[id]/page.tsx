'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { ErrorBox } from '@/components/common';
import { DocumentDetails } from '@/components/document-view';
import { PageHeader, Spinner } from '@/components/ui';
import { salesApi } from '@/lib/api/endpoints';
import { useI18n } from '@/lib/i18n';

/** S-27 Savdo tafsiloti: chek, qaytarish, almashtirish, bekor qilish. */
export default function SalePage() {
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const sale = useQuery({ queryKey: ['document', id], queryFn: () => salesApi.get(id) });
  return (
    <div>
      <PageHeader
        title={
          sale.data ? t('sales.detailTitle', { number: sale.data.number }) : t('sales.listTitle')
        }
      />
      {sale.isLoading ? <Spinner label={t('common.loading')} /> : null}
      {sale.error ? <ErrorBox error={sale.error} onRetry={() => void sale.refetch()} /> : null}
      {sale.data ? <DocumentDetails doc={sale.data} /> : null}
    </div>
  );
}
