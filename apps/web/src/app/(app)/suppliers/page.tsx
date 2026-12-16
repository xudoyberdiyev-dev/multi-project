'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { IfCan, useDebounced } from '@/components/common';
import { DataTable, useCursorList } from '@/components/list';
import { Badge, Button, Card, Input, PageHeader } from '@/components/ui';
import { suppliersApi } from '@/lib/api/endpoints';
import type { Supplier } from '@multishop/shared/api-types';
import { formatDate } from '@multishop/shared/format';
import { useI18n } from '@/lib/i18n';

/** S-50 Yetkazib beruvchilar ro'yxati. */
export default function SuppliersPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim());
  const list = useCursorList(['suppliers', q], (cursor) =>
    suppliersApi.list({ q: q || undefined, cursor, limit: 50 }),
  );
  return (
    <div>
      <PageHeader
        title={t('suppliers.title')}
        actions={
          <IfCan permission="supplier.manage">
            <Link href="/suppliers/new">
              <Button>+ {t('suppliers.new')}</Button>
            </Link>
          </IfCan>
        }
      />
      <Card>
        <div className="mb-3 max-w-sm">
          <Input
            placeholder={t('common.searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <DataTable<Supplier>
          rows={list.items}
          rowKey={(s) => s.id}
          isLoading={list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          hasMore={list.hasNextPage}
          loadingMore={list.isFetchingNextPage}
          onLoadMore={() => void list.fetchNextPage()}
          onRowClick={(s) => router.push(`/suppliers/${s.id}`)}
          columns={[
            {
              key: 'name',
              title: t('common.name'),
              render: (s) => (
                <span>
                  {s.name}
                  {!s.isActive ? (
                    <span className="ml-2">
                      <Badge tone="neutral">{t('common.inactive')}</Badge>
                    </span>
                  ) : null}
                </span>
              ),
            },
            { key: 'phone', title: t('common.phone'), render: (s) => s.phone ?? '—' },
            {
              key: 'note',
              title: t('common.note'),
              render: (s) => s.note ?? '—',
              className: 'whitespace-normal',
            },
            {
              key: 'created',
              title: t('common.createdAt'),
              render: (s) => formatDate(s.createdAt),
            },
          ]}
        />
      </Card>
    </div>
  );
}
