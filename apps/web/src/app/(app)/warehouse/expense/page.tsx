'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { ErrorBox, MoneyText } from '@/components/common';
import {
  DocCreated,
  emptyPayment,
  paymentRowsValid,
  paymentsSum,
  toPaymentLines,
} from '@/components/doc-result';
import { CurrencySelect, PaymentsEditor, type PaymentRow } from '@/components/pickers';
import { Alert, Button, Card, Field, Input, PageHeader, Select, Textarea } from '@/components/ui';
import { warehouseApi } from '@/lib/api/endpoints';
import type {
  Currency,
  DocumentView,
  ExpenseInput,
  ExpenseKind,
} from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { cmpMoney, isPositive, isValidMoneyInput, parseMoneyInput } from '@multishop/shared/money';
import { useDocumentSubmit } from '@/lib/use-submit';

const KINDS: ExpenseKind[] = ['TRANSPORT', 'OTHER_GOODS'];

/** S-55 Xarajat (yo'l haqi): kirimga bog'lash mumkin (`?relatedDocId=`). */
export default function ExpensePage() {
  return (
    <Suspense>
      <ExpenseForm />
    </Suspense>
  );
}

function ExpenseForm() {
  const { t } = useI18n();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const initialCurrency = (
    params.get('currency') === 'UZS' ? 'UZS' : params.get('currency') === 'USD' ? 'USD' : 'UZS'
  ) as Currency;
  const [kind, setKind] = useState<ExpenseKind>('TRANSPORT');
  const [relatedDocId, setRelatedDocId] = useState(params.get('relatedDocId') ?? '');
  const [currency, setCurrency] = useState<Currency>(initialCurrency);
  const [total, setTotal] = useState('');
  const [payments, setPayments] = useState<PaymentRow[]>([emptyPayment(initialCurrency)]);
  const [note, setNote] = useState('');
  const [created, setCreated] = useState<DocumentView | null>(null);
  const submit = useDocumentSubmit(
    (body: ExpenseInput, key: string) => warehouseApi.expense(body, key),
    (doc) => {
      setCreated(doc);
      void queryClient.invalidateQueries();
    },
  );
  const totalValid = isValidMoneyInput(total) && isPositive(parseMoneyInput(total));
  const paid = paymentsSum(payments);
  const overpaid = totalValid && cmpMoney(paid, parseMoneyInput(total)!) > 0;
  const canSubmit = totalValid && paymentRowsValid(payments) && !overpaid;
  const send = () =>
    canSubmit &&
    submit.mutate({
      expenseKind: kind,
      relatedDocId: relatedDocId.trim() || null,
      currency,
      total: parseMoneyInput(total)!,
      payments: toPaymentLines(payments, currency),
      note: note.trim() || null,
    });

  if (created) {
    return (
      <div className="max-w-3xl">
        <PageHeader title={t('warehouse.expenseTitle')} />
        <DocCreated
          doc={created}
          onNew={() => {
            setTotal('');
            setPayments([emptyPayment(currency)]);
            setNote('');
            setRelatedDocId('');
            setCreated(null);
            submit.reset();
          }}
        />
      </div>
    );
  }
  return (
    <div className="max-w-2xl">
      <PageHeader title={t('warehouse.expenseTitle')} />
      <Card>
        <div className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('warehouse.expenseKind')}>
              {(id) => (
                <Select
                  id={id}
                  value={kind}
                  onChange={(e) => setKind(e.target.value as ExpenseKind)}
                >
                  {KINDS.map((k) => (
                    <option key={k} value={k}>
                      {t(`enums.expenseKind.${k}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t('warehouse.relatedPurchase')}>
              {(id) => (
                <Input
                  id={id}
                  value={relatedDocId}
                  onChange={(e) => setRelatedDocId(e.target.value)}
                />
              )}
            </Field>
            <Field label={t('common.currency')}>
              {(id) => (
                <CurrencySelect
                  id={id}
                  value={currency}
                  onChange={(c) => {
                    setCurrency(c);
                    setPayments(payments.map((p) => ({ ...p, currency: c })));
                  }}
                />
              )}
            </Field>
            <Field
              label={t('common.amount')}
              error={total && !totalValid ? t('common.invalidMoney') : null}
            >
              {(id) => (
                <Input
                  id={id}
                  inputMode="decimal"
                  value={total}
                  onChange={(e) => setTotal(e.target.value)}
                />
              )}
            </Field>
          </div>
          <Field label={t('common.payments')}>
            {() => (
              <PaymentsEditor rows={payments} onChange={setPayments} fixedCurrency={currency} />
            )}
          </Field>
          <p className="text-sm text-slate-600">
            {t('warehouse.paidNow')}: <MoneyText value={paid} currency={currency} />
          </p>
          {overpaid ? <Alert tone="amber">{t('warehouse.paymentExceeds')}</Alert> : null}
          <Field label={t('common.note')}>
            {(id) => (
              <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            )}
          </Field>
          {submit.error ? <ErrorBox error={submit.error} onRetry={send} /> : null}
          <div>
            <Button onClick={send} disabled={!canSubmit || submit.isPending}>
              {submit.isPending ? t('common.submitting') : t('warehouse.submitDocument')}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
