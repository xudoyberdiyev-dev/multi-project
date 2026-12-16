'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { IfCan, MoneyText, useDebounced } from '@/components/common';
import { DataTable, useCursorList } from '@/components/list';
import { Alert, Badge, Button, Card, Input, PageHeader, Select } from '@/components/ui';
import { customersApi } from '@/lib/api/endpoints';
import type { Customer, CustomerType } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { isZero } from '@multishop/shared/money';

const balance = (c: Customer, currency: 'UZS' | 'USD') =>
  c.balances.find((b) => b.currency === currency);

/** S-40 Mijozlar ro'yxati: qidiruv, tur, qarz bo'yicha saralash. */
export default function CustomersPage() {
  return (
    <Suspense>
      <CustomersList />
    </Suspense>
  );
}

function CustomersList() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const paymentMode = params.get('payment') === '1';
  const [query, setQuery] = useState('');
  const [type, setType] = useState<CustomerType | ''>('');
  const [sort, setSort] = useState<'name' | 'debt'>(
    params.get('sort') === 'debt' ? 'debt' : 'name',
  );
  const q = useDebounced(query.trim());
  const list = useCursorList(['customers', q, type, sort], (cursor) =>
    customersApi.list({ q: q || undefined, type: type || undefined, sort, cursor, limit: 50 }),
  );
  return (
    <div>
      <PageHeader
        title={t('customers.title')}
        actions={
          <IfCan permission="customer.manage">
            <Link href="/customers/new">
              <Button>+ {t('customers.new')}</Button>
            </Link>
          </IfCan>
        }
      />
      {paymentMode ? (
        <div className="mb-3">
          <Alert tone="primary">{t('customers.pickCustomer')}</Alert>
        </div>
      ) : null}
      <Card>
        <div className="mb-3 grid gap-2 sm:grid-cols-4">
          <Input
            placeholder={t('common.searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Select
            aria-label={t('common.type')}
            value={type}
            onChange={(e) => setType(e.target.value as CustomerType | '')}
          >
            <option value="">{t('customers.allTypes')}</option>
            <option value="RETAIL">{t('enums.customerType.RETAIL')}</option>
            <option value="WHOLESALE">{t('enums.customerType.WHOLESALE')}</option>
          </Select>
          <Select
            aria-label={t('common.actions')}
            value={sort}
            onChange={(e) => setSort(e.target.value as 'name' | 'debt')}
          >
            <option value="name">{t('customers.sortName')}</option>
            <option value="debt">{t('customers.sortDebt')}</option>
          </Select>
        </div>
        <DataTable<Customer>
          rows={list.items}
          rowKey={(c) => c.id}
          isLoading={list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          hasMore={list.hasNextPage}
          loadingMore={list.isFetchingNextPage}
          onLoadMore={() => void list.fetchNextPage()}
          onRowClick={(c) => router.push(`/customers/${c.id}${paymentMode ? '?payment=1' : ''}`)}
          columns={[
            {
              key: 'name',
              title: t('common.name'),
              render: (c) => (
                <span>
                  {c.name}
                  {!c.isActive ? (
                    <span className="ml-2">
                      <Badge tone="neutral">{t('common.inactive')}</Badge>
                    </span>
                  ) : null}
                </span>
              ),
            },
            { key: 'phone', title: t('common.phone'), render: (c) => c.phone ?? '—' },
            {
              key: 'type',
              title: t('common.type'),
              render: (c) => t(`enums.customerType.${c.type}`),
            },
            {
              key: 'debtUzs',
              title: t('customers.debtUzs'),
              className: 'text-right',
              render: (c) => <MoneyText value={balance(c, 'UZS')?.debt ?? '0'} currency="UZS" />,
            },
            {
              key: 'debtUsd',
              title: t('customers.debtUsd'),
              className: 'text-right',
              render: (c) => <MoneyText value={balance(c, 'USD')?.debt ?? '0'} currency="USD" />,
            },
            {
              key: 'advance',
              title: t('common.advance'),
              className: 'text-right',
              render: (c) => (
                <span className="flex flex-col items-end">
                  {c.balances
                    .filter((b) => !isZero(b.advance))
                    .map((b) => (
                      <MoneyText key={b.currency} value={b.advance} currency={b.currency} />
                    ))}
                </span>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
