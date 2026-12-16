'use client';

import { useState } from 'react';
import { useDebounced } from '@/components/common';
import { DataTable, useCursorList } from '@/components/list';
import { Card, Input, Modal, PageHeader } from '@/components/ui';
import { auditApi } from '@/lib/api/endpoints';
import type { AuditLogEntry } from '@multishop/shared/api-types';
import { formatDateTime } from '@multishop/shared/format';
import { useI18n } from '@/lib/i18n';

/** S-91 Audit jurnali: kim, qachon, nima qildi (faqat o'qish). */
export default function AuditPage() {
  const { t } = useI18n();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [open, setOpen] = useState<AuditLogEntry | null>(null);
  const a = useDebounced(action.trim());
  const e = useDebounced(entityType.trim());
  const list = useCursorList(['audit', from, to, a, e], (cursor) =>
    auditApi.list({
      from: from || undefined,
      to: to || undefined,
      action: a || undefined,
      entityType: e || undefined,
      cursor,
      limit: 100,
    }),
  );
  return (
    <div>
      <PageHeader title={t('audit.title')} />
      <Card>
        <div className="mb-3 grid gap-2 sm:grid-cols-4">
          <Input
            aria-label={t('common.from')}
            type="date"
            value={from}
            onChange={(ev) => setFrom(ev.target.value)}
          />
          <Input
            aria-label={t('common.to')}
            type="date"
            value={to}
            onChange={(ev) => setTo(ev.target.value)}
          />
          <Input
            placeholder={t('audit.action')}
            value={action}
            onChange={(ev) => setAction(ev.target.value)}
          />
          <Input
            placeholder={t('audit.entityType')}
            value={entityType}
            onChange={(ev) => setEntityType(ev.target.value)}
          />
        </div>
        <DataTable<AuditLogEntry>
          rows={list.items}
          rowKey={(r) => r.id}
          isLoading={list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          hasMore={list.hasNextPage}
          loadingMore={list.isFetchingNextPage}
          onLoadMore={() => void list.fetchNextPage()}
          onRowClick={setOpen}
          columns={[
            { key: 'when', title: t('audit.when'), render: (r) => formatDateTime(r.createdAt) },
            {
              key: 'user',
              title: t('common.user'),
              render: (r) => r.userName ?? r.userId?.slice(0, 8) ?? '—',
            },
            { key: 'action', title: t('audit.action'), render: (r) => r.action },
            { key: 'entity', title: t('audit.entityType'), render: (r) => r.entityType },
            {
              key: 'id',
              title: t('audit.entityId'),
              render: (r) => r.entityId?.slice(0, 8) ?? '—',
            },
          ]}
        />
      </Card>
      <Modal
        open={!!open}
        title={open ? `${open.action} · ${open.entityType}` : ''}
        onClose={() => setOpen(null)}
        wide
      >
        <pre className="max-h-[60vh] overflow-auto rounded bg-slate-50 p-3 text-xs">
          {open ? JSON.stringify(open.payload, null, 2) : ''}
        </pre>
      </Modal>
    </div>
  );
}
