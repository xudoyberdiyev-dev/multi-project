'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { ErrorBox } from '@/components/common';
import { DocumentDetails } from '@/components/document-view';
import { PageHeader, Spinner } from '@/components/ui';
import { documentsApi } from '@/lib/api/endpoints';
import { useI18n } from '@/lib/i18n';

/** S-37 Hujjat tafsiloti va bekor qilish (teskari hujjat). */
export default function DocumentPage() {
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const doc = useQuery({ queryKey: ['document', id], queryFn: () => documentsApi.get(id) });
  return (
    <div>
      <PageHeader
        title={
          doc.data ? t('documents.detailTitle', { number: doc.data.number }) : t('documents.title')
        }
      />
      {doc.isLoading ? <Spinner label={t('common.loading')} /> : null}
      {doc.error ? <ErrorBox error={doc.error} onRetry={() => void doc.refetch()} /> : null}
      {doc.data ? <DocumentDetails doc={doc.data} /> : null}
    </div>
  );
}
