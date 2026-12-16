'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { DataTable, useCursorList } from '@/components/list';
import { Badge, Button, Card, PageHeader } from '@/components/ui';
import { UNREAD_COUNT_KEY } from '@/components/shell';
import { notificationsApi } from '@/lib/api/endpoints';
import type { Notification } from '@multishop/shared/api-types';
import { formatDateTime } from '@multishop/shared/format';
import { describeNotification, notificationTarget } from '@/lib/notifications';
import { useI18n } from '@/lib/i18n';

/** S-11 Xabarnomalar: muddati o'tgan qarz, kam qoldiq, eskirgan kurs. */
export default function NotificationsPage() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const list = useCursorList(['notifications'], (cursor) =>
    notificationsApi.list({ cursor, limit: 50 }),
  );
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    void queryClient.invalidateQueries({ queryKey: UNREAD_COUNT_KEY });
  };
  const read = useMutation({
    mutationFn: (id: string) => notificationsApi.read(id),
    onSuccess: refresh,
  });
  const readAll = useMutation({ mutationFn: notificationsApi.readAll, onSuccess: refresh });
  return (
    <div className="max-w-4xl">
      <PageHeader
        title={t('notifications.title')}
        actions={
          list.items.some((n) => !n.readAt) ? (
            <Button
              variant="secondary"
              disabled={readAll.isPending}
              onClick={() => readAll.mutate()}
            >
              {t('notifications.markAllRead')}
            </Button>
          ) : null
        }
      />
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
                <Link href={notificationTarget(n)} className="text-indigo-600 hover:underline">
                  {t(`enums.notificationType.${n.type}`)}
                </Link>
              ),
            },
            {
              key: 'text',
              title: t('common.details'),
              className: 'whitespace-normal',
              render: (n) => describeNotification(n, t),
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
