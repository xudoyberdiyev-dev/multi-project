'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { MoneyText } from '@/components/common';
import { StatusBadge } from '@/components/document-view';
import { DataTable, useCursorList } from '@/components/list';
import { Card, Input, PageHeader, Select } from '@/components/ui';
import { documentsApi } from '@/lib/api/endpoints';
import {
  DOCUMENT_TYPES,
  type DocumentSummary,
  type DocumentType,
} from '@multishop/shared/api-types';
import { formatDate } from '@multishop/shared/format';
import { useI18n } from '@/lib/i18n';

/** S-37 Hujjatlar ro'yxati: tur va sana bo'yicha filtr. */
export default function DocumentsPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [type, setType] = useState<DocumentType | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const list = useCursorList(['documents', type, from, to], (cursor) =>
    documentsApi.list({
      type: type || undefined,
      from: from || undefined,
      to: to || undefined,
      cursor,
      limit: 50,
    }),
  );
  return (
    <div>
      <PageHeader title={t('documents.title')} />
      <Card>
        <div className="mb-3 grid gap-2 sm:grid-cols-4">
          <Select
            aria-label={t('common.type')}
            value={type}
            onChange={(e) => setType(e.target.value as DocumentType | '')}
          >
            <option value="">{t('documents.allTypes')}</option>
            {DOCUMENT_TYPES.map((d) => (
              <option key={d} value={d}>
                {t(`enums.documentType.${d}`)}
              </option>
            ))}
          </Select>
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
        </div>
        <DataTable<DocumentSummary>
          rows={list.items}
          rowKey={(d) => d.id}
          isLoading={list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          hasMore={list.hasNextPage}
          loadingMore={list.isFetchingNextPage}
          onLoadMore={() => void list.fetchNextPage()}
          onRowClick={(d) => router.push(`/documents/${d.id}`)}
          columns={[
            { key: 'number', title: t('common.number'), render: (d) => d.number },
            { key: 'date', title: t('common.date'), render: (d) => formatDate(d.documentDate) },
            {
              key: 'type',
              title: t('common.type'),
              render: (d) => t(`enums.documentType.${d.type}`),
            },
            {
              key: 'status',
              title: t('common.status'),
              render: (d) => <StatusBadge status={d.status} />,
            },
            {
              key: 'total',
              title: t('common.total'),
              className: 'text-right',
              render: (d) => <MoneyText value={d.total} currency={d.currency} />,
            },
          ]}
        />
      </Card>
    </div>
  );
}
