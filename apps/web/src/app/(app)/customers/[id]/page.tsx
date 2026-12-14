'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { ConfirmDialog } from '@/components/confirm';
import { DocLink, ErrorBox, IfCan, MoneyText, SuccessBox } from '@/components/common';
import { emptyPayment, paymentRowsValid, toPaymentLines } from '@/components/doc-result';
import { DataTable, useCursorList } from '@/components/list';
import { CurrencySelect, PaymentsEditor, type PaymentRow } from '@/components/pickers';
import {
  Badge,
  Button,
  Card,
  Field,
  Input,
  Modal,
  PageHeader,
  Spinner,
  Table,
  Td,
  Textarea,
  Th,
} from '@/components/ui';
import { customersApi } from '@/lib/api/endpoints';
import { CURRENCIES, type Currency, type CustomerDetail, type LedgerEntry } from '@/lib/api/types';
import { formatDate, formatDateTime } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { formatMoney, isZero, toMoneyString } from '@/lib/money';
import { useCustomer } from '@/lib/queries';
import { useDocumentSubmit } from '@/lib/use-submit';

/** S-41 Mijoz kartochkasi: qarz/avans har valyutada, jami xarid, tarix lentasi; to'lov, tuzatish, SMS. */
export default function CustomerPage() {
  return (
    <Suspense>
      <CustomerCard />
    </Suspense>
  );
}

function CustomerCard() {
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const customer = useCustomer(id, true);
  const [paymentOpen, setPaymentOpen] = useState(params.get('payment') === '1');
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [smsOpen, setSmsOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const c = customer.data;

  return (
    <div>
      <PageHeader
        title={c?.name ?? t('customers.title')}
        subtitle={c ? `${c.phone ?? ''} · ${t(`enums.customerType.${c.type}`)}` : undefined}
        actions={
          c ? (
            <div className="flex flex-wrap gap-2">
              <IfCan permission="payment.receive">
                <Button onClick={() => setPaymentOpen(true)}>{t('customers.payment')}</Button>
              </IfCan>
              <IfCan permission="debt.adjust">
                <Button variant="secondary" onClick={() => setAdjustOpen(true)}>
                  {t('customers.adjust')}
                </Button>
              </IfCan>
              <IfCan permission="sms.send">
                <Button variant="secondary" onClick={() => setSmsOpen(true)} disabled={!c.phone}>
                  {t('customers.sms')}
                </Button>
              </IfCan>
              <IfCan permission="customer.manage">
                <Link href={`/customers/${c.id}/edit`}>
                  <Button variant="ghost">{t('common.edit')}</Button>
                </Link>
              </IfCan>
            </div>
          ) : null
        }
      />
      {customer.isLoading ? <Spinner label={t('common.loading')} /> : null}
      {customer.error ? (
        <ErrorBox error={customer.error} onRetry={() => void customer.refetch()} />
      ) : null}
      {notice ? (
        <div className="mb-3">
          <SuccessBox>{notice}</SuccessBox>
        </div>
      ) : null}
      {c ? (
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={`${t('common.debt')} / ${t('common.advance')}`}>
              <Table>
                <thead className="bg-slate-50">
                  <tr>
                    <Th>{t('common.currency')}</Th>
                    <Th className="text-right">{t('common.debt')}</Th>
                    <Th className="text-right">{t('customers.overdue')}</Th>
                    <Th className="text-right">{t('common.advance')}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {CURRENCIES.map((cur) => {
                    const b = c.balances.find((x) => x.currency === cur);
                    return (
                      <tr key={cur}>
                        <Td>{t(`enums.currencyName.${cur}`)}</Td>
                        <Td className="text-right font-medium text-red-700">
                          <MoneyText value={b?.debt ?? '0'} currency={cur} />
                        </Td>
                        <Td className="text-right">
                          {b?.overdueDebt && !isZero(b.overdueDebt) ? (
                            <Badge tone="red">
                              <MoneyText value={b.overdueDebt} currency={cur} />
                            </Badge>
                          ) : (
                            '—'
                          )}
                        </Td>
                        <Td className="text-right text-green-700">
                          <MoneyText value={b?.advance ?? '0'} currency={cur} />
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </Card>
            <Card title={t('customers.salesTotal')}>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                {(c.totals ?? []).map((x) => (
                  <div key={x.currency} className="contents">
                    <dt className="text-slate-500">{t(`enums.currencyName.${x.currency}`)}</dt>
                    <dd>
                      <MoneyText value={x.salesTotal} currency={x.currency} />
                      {x.profit !== undefined ? (
                        <span className="ml-2 text-xs text-slate-500">
                          {t('customers.profit')}:{' '}
                          <MoneyText value={x.profit} currency={x.currency} />
                        </span>
                      ) : null}
                    </dd>
                  </div>
                ))}
                <dt className="text-slate-500">{t('customers.smsMode')}</dt>
                <dd>{t(`enums.smsMode.${c.smsMode}`)}</dd>
                <dt className="text-slate-500">{t('customers.defaultDueDays')}</dt>
                <dd>{c.defaultDueDays ?? '—'}</dd>
                {c.note ? (
                  <>
                    <dt className="text-slate-500">{t('common.note')}</dt>
                    <dd className="whitespace-pre-line">{c.note}</dd>
                  </>
                ) : null}
              </dl>
            </Card>
          </div>
          <Card title={t('customers.timeline')}>
            <Ledger customerId={c.id} />
          </Card>
          {paymentOpen ? (
            <PaymentModal
              customer={c}
              onClose={() => setPaymentOpen(false)}
              onDone={() => {
                setPaymentOpen(false);
                setNotice(t('customers.paymentDone'));
              }}
            />
          ) : null}
          {adjustOpen ? (
            <AdjustModal
              customer={c}
              onClose={() => setAdjustOpen(false)}
              onDone={() => {
                setAdjustOpen(false);
                setNotice(t('customers.adjustDone'));
              }}
            />
          ) : null}
          <SmsDialog
            customerId={c.id}
            open={smsOpen}
            onClose={() => setSmsOpen(false)}
            onDone={() => {
              setSmsOpen(false);
              setNotice(t('customers.smsSent'));
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

function Ledger({ customerId }: { customerId: string }) {
  const { t } = useI18n();
  const list = useCursorList(['customer-ledger', customerId], (cursor) =>
    customersApi.ledger(customerId, { cursor, limit: 50 }),
  );
  return (
    <DataTable<LedgerEntry>
      rows={list.items}
      rowKey={(e) => e.id}
      isLoading={list.isLoading}
      error={list.error}
      onRetry={() => void list.refetch()}
      hasMore={list.hasNextPage}
      loadingMore={list.isFetchingNextPage}
      onLoadMore={() => void list.fetchNextPage()}
      columns={[
        { key: 'date', title: t('common.date'), render: (e) => formatDateTime(e.createdAt) },
        {
          key: 'doc',
          title: t('common.number'),
          render: (e) => (
            <span>
              {t(`enums.documentType.${e.documentType}`)}{' '}
              <DocLink id={e.documentId} number={e.documentNumber} />
            </span>
          ),
        },
        { key: 'kind', title: t('common.type'), render: (e) => t(`enums.ledgerKind.${e.kind}`) },
        {
          key: 'amount',
          title: t('common.amount'),
          className: 'text-right',
          render: (e) => (
            <span className={e.amount.startsWith('-') ? 'text-green-700' : 'text-red-700'}>
              <MoneyText value={e.amount} currency={e.currency} />
            </span>
          ),
        },
        {
          key: 'paid',
          title: t('sales.paid'),
          className: 'text-right',
          render: (e) =>
            e.paidCurrency && e.paidAmount ? (
              <span>
                <MoneyText value={e.paidAmount} currency={e.paidCurrency} />
                {e.conversionRate ? (
                  <span className="ml-1 text-xs text-slate-500">@{e.conversionRate}</span>
                ) : null}
              </span>
            ) : (
              '—'
            ),
        },
        { key: 'due', title: t('documents.dueDate'), render: (e) => formatDate(e.dueDate) || '—' },
      ]}
    />
  );
}

function PaymentModal({
  customer,
  onClose,
  onDone,
}: {
  customer: CustomerDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const firstDebt = customer.balances.find((b) => !isZero(b.debt))?.currency ?? 'UZS';
  const [currency, setCurrency] = useState<Currency>(firstDebt);
  const [rows, setRows] = useState<PaymentRow[]>([emptyPayment(firstDebt)]);
  const [note, setNote] = useState('');
  const submit = useDocumentSubmit(
    (input: { currency: Currency; rows: PaymentRow[]; note: string }, key: string) =>
      customersApi.payment(
        {
          customerId: customer.id,
          currency: input.currency,
          payments: toPaymentLines(input.rows),
          note: input.note || null,
        },
        key,
      ),
    () => {
      void queryClient.invalidateQueries();
      onDone();
    },
  );
  const lines = toPaymentLines(rows);
  const valid = lines.length > 0 && paymentRowsValid(rows);
  const debt = customer.balances.find((b) => b.currency === currency)?.debt ?? '0';
  return (
    <Modal
      open
      title={t('customers.paymentTitle', { name: customer.name })}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!valid || submit.isPending}
            onClick={() => submit.mutate({ currency, rows, note: note.trim() })}
          >
            {submit.isPending ? t('common.submitting') : t('common.confirm')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('customers.debtCurrency')}>
          {(fid) => <CurrencySelect id={fid} value={currency} onChange={setCurrency} />}
        </Field>
        <p className="text-sm">
          {t('common.debt')}:{' '}
          <MoneyText value={debt} currency={currency} className="font-medium text-red-700" />
        </p>
        <PaymentsEditor rows={rows} onChange={setRows} />
        <p className="text-xs text-slate-500">{t('customers.paymentCurrencyHint')}</p>
        <Field label={t('common.note')}>
          {(fid) => (
            <Textarea id={fid} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          )}
        </Field>
        {submit.error ? (
          <ErrorBox
            error={submit.error}
            onRetry={() => submit.mutate({ currency, rows, note: note.trim() })}
          />
        ) : null}
      </div>
    </Modal>
  );
}

const SIGNED_MONEY = /^-?\d{1,16}(\.\d{1,2})?$/;

function AdjustModal({
  customer,
  onClose,
  onDone,
}: {
  customer: CustomerDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [currency, setCurrency] = useState<Currency>('UZS');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const normalized = amount.replace(/\s/g, '').replace(',', '.');
  const valid = SIGNED_MONEY.test(normalized) && !isZero(normalized) && note.trim().length > 0;
  const submit = useDocumentSubmit(
    (input: { currency: Currency; amount: string; note: string }, key: string) =>
      customersApi.adjustDebt({ customerId: customer.id, ...input }, key),
    () => {
      void queryClient.invalidateQueries();
      onDone();
    },
  );
  const body = () => ({
    currency,
    amount: valid ? toMoneyString(normalized) : '0.00',
    note: note.trim(),
  });
  return (
    <>
      <Modal
        open={!confirm}
        title={t('customers.adjustTitle', { name: customer.name })}
        onClose={onClose}
        footer={
          <>
            <Button variant="secondary" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button disabled={!valid} onClick={() => setConfirm(true)}>
              {t('common.confirm')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label={t('common.currency')}>
            {(fid) => <CurrencySelect id={fid} value={currency} onChange={setCurrency} />}
          </Field>
          <Field
            label={t('customers.adjustAmount')}
            error={amount && !SIGNED_MONEY.test(normalized) ? t('common.invalidMoney') : null}
          >
            {(fid) => (
              <Input
                id={fid}
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            )}
          </Field>
          <Field label={t('customers.adjustReason')}>
            {(fid) => (
              <Textarea id={fid} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            )}
          </Field>
        </div>
      </Modal>
      <ConfirmDialog
        open={confirm}
        title={t('customers.adjustTitle', { name: customer.name })}
        busy={submit.isPending}
        error={submit.error}
        onClose={() => setConfirm(false)}
        onConfirm={() => submit.mutate(body())}
      >
        {t('customers.adjustConfirm', {
          amount: valid
            ? formatMoney(normalized, currency, {
                UZS: t('enums.currency.UZS'),
                USD: t('enums.currency.USD'),
              })
            : '',
        })}
      </ConfirmDialog>
    </>
  );
}

function SmsDialog({
  customerId,
  open,
  onClose,
  onDone,
}: {
  customerId: string;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const send = useMutation({
    mutationFn: () => customersApi.sendSms(customerId),
    onSuccess: onDone,
  });
  return (
    <ConfirmDialog
      open={open}
      title={t('customers.sms')}
      busy={send.isPending}
      error={send.error}
      onClose={onClose}
      onConfirm={() => send.mutate()}
    >
      {t('customers.smsConfirm')}
    </ConfirmDialog>
  );
}
