'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ErrorBox } from '@/components/common';
import {
  DocCreated,
  emptyPayment,
  paymentRowsValid,
  toPaymentLines,
} from '@/components/doc-result';
import { PaymentsEditor, type PaymentRow } from '@/components/pickers';
import { Button, Card, Field, PageHeader, Spinner, Textarea } from '@/components/ui';
import { salesApi } from '@/lib/api/endpoints';
import type { DocumentView, SaleReturnInput } from '@multishop/shared/api-types';
import { useAuth } from '@/lib/auth/auth';
import { useI18n } from '@/lib/i18n';
import { useDocumentSubmit } from '@/lib/use-submit';
import {
  ReturnLinesTable,
  returnQtyValid,
  toReturnLines,
  type DefectiveMap,
  type ReturnQty,
} from '../../return-lines';

/** S-28 Savdodan qaytarish: miqdorlar, ixtiyoriy pul qaytarish; qolgani qarzdan ayiriladi yoki avansga. */
export default function SaleReturnPage() {
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const sale = useQuery({ queryKey: ['sale', id], queryFn: () => salesApi.get(id) });
  const [qty, setQty] = useState<ReturnQty>({});
  const [defective, setDefective] = useState<DefectiveMap>({});
  const [refund, setRefund] = useState<PaymentRow[]>([emptyPayment()]);
  const [note, setNote] = useState('');
  const [created, setCreated] = useState<DocumentView | null>(null);
  const submit = useDocumentSubmit(
    (body: SaleReturnInput, key: string) => salesApi.saleReturn(body, key),
    (doc) => {
      setCreated(doc);
      void queryClient.invalidateQueries();
    },
  );
  const s = sale.data;
  const lines = s ? toReturnLines(s.lines, qty, defective) : [];
  const canSubmit =
    !!s && lines.length > 0 && returnQtyValid(s.lines, qty) && paymentRowsValid(refund);
  const send = () =>
    s &&
    canSubmit &&
    submit.mutate({
      saleId: s.id,
      lines,
      payments: toPaymentLines(refund, s.currency),
      note: note.trim() || null,
    });

  return (
    <div className="max-w-4xl">
      <PageHeader title={s ? t('sales.returnTitle', { number: s.number }) : t('sales.return')} />
      {sale.isLoading ? <Spinner label={t('common.loading')} /> : null}
      {sale.error ? <ErrorBox error={sale.error} onRetry={() => void sale.refetch()} /> : null}
      {created ? <DocCreated doc={created} onNew={() => history.back()} /> : null}
      {s && !created ? (
        <Card>
          <div className="flex flex-col gap-4">
            <ReturnLinesTable
              sale={s}
              qty={qty}
              onChange={setQty}
              defective={defective}
              onDefectiveChange={can('writeoff.create') ? setDefective : undefined}
            />
            {Object.values(defective).some(Boolean) ? (
              <p className="text-xs text-slate-500">{t('sales.defectiveHint')}</p>
            ) : null}
            <Field label={t('sales.refund')} hint={t('sales.refundHint')}>
              {() => (
                <PaymentsEditor rows={refund} onChange={setRefund} fixedCurrency={s.currency} />
              )}
            </Field>
            <Field label={t('common.note')}>
              {(fid) => (
                <Textarea
                  id={fid}
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              )}
            </Field>
            {submit.error ? <ErrorBox error={submit.error} onRetry={send} /> : null}
            <div>
              <Button onClick={send} disabled={!canSubmit || submit.isPending}>
                {submit.isPending ? t('common.submitting') : t('sales.returnSubmit')}
              </Button>
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
