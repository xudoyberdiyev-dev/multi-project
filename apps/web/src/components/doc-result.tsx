'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Currency, DocumentView, PaymentLine } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { isPositive, isValidMoneyInput, parseMoneyInput, sumMoney } from '@multishop/shared/money';
import { SuccessBox } from './common';
import type { PaymentRow } from './pickers';
import { Button } from './ui';

/** To'lov qatorlaridan bo'sh/nolni tashlab, API formatiga o'tkazadi. */
export function toPaymentLines(rows: PaymentRow[], currency?: Currency): PaymentLine[] {
  return rows
    .filter(
      (r) =>
        r.amount.trim() !== '' &&
        isValidMoneyInput(r.amount) &&
        isPositive(parseMoneyInput(r.amount)),
    )
    .map((r) => ({
      method: r.method,
      currency: currency ?? r.currency,
      amount: parseMoneyInput(r.amount)!,
    }));
}

export const paymentRowsValid = (rows: PaymentRow[]) =>
  rows.every((r) => r.amount.trim() === '' || isValidMoneyInput(r.amount));

export const paymentsSum = (rows: PaymentRow[]) =>
  sumMoney(toPaymentLines(rows).map((p) => p.amount));

export const emptyPayment = (currency: Currency = 'UZS'): PaymentRow => ({
  method: 'CASH',
  currency,
  amount: '',
});

/** Hujjat yaratilgandan keyingi xabar: raqam, hujjatni ochish, yangi hujjat. */
export function DocCreated({
  doc,
  onNew,
  extra,
}: {
  doc: Pick<DocumentView, 'id' | 'number'>;
  onNew: () => void;
  extra?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <SuccessBox
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href={`/documents/${doc.id}`}>
            <Button size="sm" variant="secondary">
              {t('common.viewDocument')}
            </Button>
          </Link>
          {extra}
          <Button size="sm" onClick={onNew}>
            {t('common.newDocument')}
          </Button>
        </div>
      }
    >
      {t('common.documentCreated', { number: doc.number })}
    </SuccessBox>
  );
}
