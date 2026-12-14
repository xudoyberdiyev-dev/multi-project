'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { DataTable, useCursorList } from '@/components/list';
import { Badge, Button, Card, PageHeader } from '@/components/ui';
import { notificationsApi } from '@/lib/api/endpoints';
import type { Notification } from '@/lib/api/types';
import { formatDateTime } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

const TARGET: Record<Notification['type'], (n: Notification) => string> = {
  OVERDUE_DEBT: (n) =>
    typeof n.payload.customerId === 'string'
      ? `/customers/${n.payload.customerId}`
      : '/customers?sort=debt',
  LOW_STOCK: () => '/stock?lowOnly=1',
  RATE_STALE: () => '/',
};

/** Eslatma matni: payload'dagi oddiy maydonlar (nom, summa) bo'lsa — qo'shiladi. */
function describe(n: Notification): string {
  const parts = ['name', 'customerName', 'productName', 'amount', 'currency']
    .map((k) => n.payload[k])
    .filter((v): v is string | number => typeof v === 'string' || typeof v === 'number');
  return parts.join(' · ');
}

/** S-11 Xabarnomalar: muddati o'tgan qarz, kam qoldiq, eskirgan kurs. */
export default function NotificationsPage() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const list = useCursorList(['notifications'], (cursor) =>
    notificationsApi.list({ cursor, limit: 50 }),
  );
  const read = useMutation({
    mutationFn: (id: string) => notificationsApi.read(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
  return (
    <div className="max-w-4xl">
      <PageHeader title={t('notifications.title')} />
      <Card>
        <DataTable<Notification>
          rows={list.items}
          rowKey={(n) => n.id}
          isLoading={list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          empty={t('notifications.empty')}
          hasMore={list.hasNextPage}
          loadingMore={list.isFetchingNextPage}
          onLoadMore={() => void list.fetchNextPage()}
          columns={[
            { key: 'when', title: t('common.date'), render: (n) => formatDateTime(n.createdAt) },
            {
              key: 'type',
              title: t('common.type'),
              render: (n) => (
                <Link href={TARGET[n.type](n)} className="text-indigo-600 hover:underline">
                  {t(`enums.notificationType.${n.type}`)}
                </Link>
              ),
            },
            {
              key: 'text',
              title: t('common.details'),
              className: 'whitespace-normal',
              render: describe,
            },
            {
              key: 'read',
              title: '',
              className: 'text-right',
              render: (n) =>
                n.readAt ? null : (
                  <span className="inline-flex items-center gap-2">
                    <Badge tone="indigo">{t('notifications.unread')}</Badge>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={read.isPending}
                      onClick={() => read.mutate(n.id)}
                    >
                      {t('notifications.markRead')}
                    </Button>
                  </span>
                ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
