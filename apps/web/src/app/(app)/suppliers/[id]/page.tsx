'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { ErrorBox, IfCan, MoneyText, SuccessBox } from '@/components/common';
import { StatusBadge } from '@/components/document-view';
import { emptyPayment, paymentRowsValid, toPaymentLines } from '@/components/doc-result';
import { DataTable, useCursorList } from '@/components/list';
import { CurrencySelect, PaymentsEditor, type PaymentRow } from '@/components/pickers';
import { Button, Card, Field, Modal, PageHeader, Spinner, Textarea } from '@/components/ui';
import { documentsApi, suppliersApi } from '@/lib/api/endpoints';
import {
  CURRENCIES,
  type Currency,
  type DocumentSummary,
  type SupplierDetail,
} from '@/lib/api/types';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { isZero } from '@/lib/money';
import { useSupplier } from '@/lib/queries';
import { useDocumentSubmit } from '@/lib/use-submit';

/** S-51 Yetkazib beruvchi kartochkasi: bizning qarzimiz, kirim/to'lov hujjatlari, to'lov, qaytarish. */
export default function SupplierPage() {
  const { t } = useI18n();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const supplier = useSupplier(id, true);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const s = supplier.data;
  const docs = useCursorList(['documents', 'supplier', id], (cursor) =>
    documentsApi.list({ supplierId: id, cursor, limit: 50 }),
  );
  return (
    <div>
      <PageHeader
        title={s?.name ?? t('suppliers.title')}
        subtitle={s?.phone ?? undefined}
        actions={
          s ? (
            <div className="flex flex-wrap gap-2">
              <IfCan permission="supplier.pay">
                <Button onClick={() => setPaymentOpen(true)}>{t('suppliers.payment')}</Button>
              </IfCan>
              <IfCan permission="purchase.return">
                <Link href={`/suppliers/${s.id}/return`}>
                  <Button variant="secondary">{t('suppliers.return')}</Button>
                </Link>
              </IfCan>
              <IfCan permission="supplier.manage">
                <Link href={`/suppliers/${s.id}/edit`}>
                  <Button variant="ghost">{t('common.edit')}</Button>
                </Link>
              </IfCan>
            </div>
          ) : null
        }
      />
      {supplier.isLoading ? <Spinner label={t('common.loading')} /> : null}
      {supplier.error ? (
        <ErrorBox error={supplier.error} onRetry={() => void supplier.refetch()} />
      ) : null}
      {notice ? (
        <div className="mb-3">
          <SuccessBox>{notice}</SuccessBox>
        </div>
      ) : null}
      {s ? (
        <div className="flex flex-col gap-4">
          <Card title={t('suppliers.ourDebt')}>
            <div className="flex flex-wrap gap-6">
              {CURRENCIES.map((cur) => (
                <div key={cur}>
                  <p className="text-xs text-slate-500">{t(`enums.currencyName.${cur}`)}</p>
                  <p className="text-lg font-semibold text-red-700">
                    <MoneyText
                      value={s.balances.find((b) => b.currency === cur)?.debt ?? '0'}
                      currency={cur}
                    />
                  </p>
                </div>
              ))}
            </div>
            {s.note ? (
              <p className="mt-3 whitespace-pre-line text-sm text-slate-600">{s.note}</p>
            ) : null}
          </Card>
          <Card title={t('suppliers.ledger')}>
            <DataTable<DocumentSummary>
              rows={docs.items}
              rowKey={(d) => d.id}
              isLoading={docs.isLoading}
              error={docs.error}
              onRetry={() => void docs.refetch()}
              hasMore={docs.hasNextPage}
              loadingMore={docs.isFetchingNextPage}
              onLoadMore={() => void docs.fetchNextPage()}
              onRowClick={(d) => router.push(`/documents/${d.id}`)}
              columns={[
                { key: 'date', title: t('common.date'), render: (d) => formatDate(d.documentDate) },
                {
                  key: 'type',
                  title: t('common.type'),
                  render: (d) => t(`enums.documentType.${d.type}`),
                },
                { key: 'number', title: t('common.number'), render: (d) => d.number },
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
          {paymentOpen ? (
            <SupplierPaymentModal
              supplier={s}
              onClose={() => setPaymentOpen(false)}
              onDone={() => {
                setPaymentOpen(false);
                setNotice(t('suppliers.paymentDone'));
              }}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function SupplierPaymentModal({
  supplier,
  onClose,
  onDone,
}: {
  supplier: SupplierDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const first = supplier.balances.find((b) => !isZero(b.debt))?.currency ?? 'USD';
  const [currency, setCurrency] = useState<Currency>(first);
  const [rows, setRows] = useState<PaymentRow[]>([emptyPayment(first)]);
  const [note, setNote] = useState('');
  const submit = useDocumentSubmit(
    (input: { currency: Currency; rows: PaymentRow[]; note: string }, key: string) =>
      suppliersApi.payment(
        {
          supplierId: supplier.id,
          currency: input.currency,
          payments: toPaymentLines(input.rows, input.currency),
          note: input.note || null,
        },
        key,
      ),
    () => {
      void queryClient.invalidateQueries();
      onDone();
    },
  );
  const valid = toPaymentLines(rows).length > 0 && paymentRowsValid(rows);
  const send = () => submit.mutate({ currency, rows, note: note.trim() });
  return (
    <Modal
      open
      title={t('suppliers.paymentTitle', { name: supplier.name })}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={!valid || submit.isPending} onClick={send}>
            {submit.isPending ? t('common.submitting') : t('common.confirm')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('common.currency')}>
          {(fid) => <CurrencySelect id={fid} value={currency} onChange={setCurrency} />}
        </Field>
        <p className="text-sm">
          {t('suppliers.ourDebt')}:{' '}
          <MoneyText
            value={supplier.balances.find((b) => b.currency === currency)?.debt ?? '0'}
            currency={currency}
          />
        </p>
        <PaymentsEditor rows={rows} onChange={setRows} fixedCurrency={currency} />
        <Field label={t('common.note')}>
          {(fid) => (
            <Textarea id={fid} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          )}
        </Field>
        {submit.error ? <ErrorBox error={submit.error} onRetry={send} /> : null}
      </div>
    </Modal>
  );
}
