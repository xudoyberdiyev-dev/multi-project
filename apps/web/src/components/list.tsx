'use client';

import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Page } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { ErrorBox } from './common';
import { Button, EmptyState, Spinner, Table, Td, Th } from './ui';

/** Kursor bilan sahifalash (ADR-019 qoida 6): `?cursor=&limit=`, javob `{items, nextCursor}`. */
export function useCursorList<T>(
  key: QueryKey,
  fetchPage: (cursor: string | undefined) => Promise<Page<T>>,
  enabled = true,
) {
  const query = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  return { ...query, items };
}

export interface Column<T> {
  key: string;
  title: ReactNode;
  render: (row: T) => ReactNode;
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  isLoading,
  error,
  empty,
  hasMore,
  loadingMore,
  onLoadMore,
  onRetry,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  isLoading?: boolean;
  error?: unknown;
  empty?: ReactNode;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  onRetry?: () => void;
}) {
  const { t } = useI18n();
  if (error && !rows.length) return <ErrorBox error={error} onRetry={onRetry} />;
  if (isLoading) return <Spinner label={t('common.loading')} />;
  if (!rows.length) return <EmptyState text={empty ?? t('common.empty')} />;
  return (
    <div>
      <Table>
        <thead className="bg-slate-50">
          <tr>
            {columns.map((c) => (
              <Th key={c.key} className={c.className}>
                {c.title}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              className={onRowClick ? 'cursor-pointer hover:bg-slate-50' : undefined}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((c) => (
                <Td key={c.key} className={c.className}>
                  {c.render(row)}
                </Td>
              ))}
            </tr>
          ))}
        </tbody>
      </Table>
      {hasMore ? (
        <div className="mt-3 flex justify-center">
          <Button variant="secondary" onClick={onLoadMore} disabled={loadingMore}>
            {loadingMore ? t('common.loading') : t('common.loadMore')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
