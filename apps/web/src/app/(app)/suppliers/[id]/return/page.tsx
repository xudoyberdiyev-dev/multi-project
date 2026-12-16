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
import {
  StockLinesEditor,
  toStockLines,
  validStockLines,
  type StockLineDraft,
} from '@/components/lines';
import { LocationSelect, PaymentsEditor, type PaymentRow } from '@/components/pickers';
import { Button, Card, Field, PageHeader, Select, Textarea } from '@/components/ui';
import { suppliersApi, warehouseApi } from '@/lib/api/endpoints';
import { formatDate } from '@multishop/shared/format';
import type { DocumentView, PurchaseReturnInput } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { useSupplier } from '@/lib/queries';
import { useDocumentSubmit } from '@/lib/use-submit';

/**
 * S-54 Yetkazib beruvchiga qaytarish: joy, qatorlar, bog'liq kirim (ixtiyoriy — tanlansa tovar faqat
 * shu kirim partiyalaridan), yetkazib beruvchi qaytargan pul (qarzdan ortig'i).
 */
export default function PurchaseReturnPage() {
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const supplier = useSupplier(id, true);
  const [locationId, setLocationId] = useState('');
  const [relatedDocId, setRelatedDocId] = useState('');
  const [lines, setLines] = useState<StockLineDraft[]>([]);
  const [note, setNote] = useState('');
  const [refund, setRefund] = useState<PaymentRow[]>([emptyPayment()]);
  // Shu yetkazib beruvchining tasdiqlangan kirimlari (lentaning birinchi sahifasi).
  const purchases = useQuery({
    queryKey: ['supplier-timeline', id, 'purchases'],
    queryFn: () => suppliersApi.timeline(id, { limit: 100 }),
    select: (page) => page.items.filter((d) => d.type === 'PURCHASE' && d.status === 'POSTED'),
  });
  const [created, setCreated] = useState<DocumentView | null>(null);
  const submit = useDocumentSubmit(
    (body: PurchaseReturnInput, key: string) => warehouseApi.purchaseReturn(body, key),
    (doc) => {
      setCreated(doc);
      void queryClient.invalidateQueries();
    },
  );
  const canSubmit = !!locationId && validStockLines(lines) && paymentRowsValid(refund);
  const payments = toPaymentLines(refund);
  const send = () =>
    canSubmit &&
    submit.mutate({
      supplierId: id,
      locationId,
      relatedDocId: relatedDocId.trim() || null,
      lines: toStockLines(lines),
      ...(payments.length ? { payments } : {}),
      note: note.trim() || null,
    });
  return (
    <div className="max-w-4xl">
      <PageHeader title={t('suppliers.returnTitle', { name: supplier.data?.name ?? '' })} />
      {created ? (
        <DocCreated
          doc={created}
          onNew={() => {
            setLines([]);
            setCreated(null);
            submit.reset();
          }}
        />
      ) : (
        <Card>
          <div className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('common.location')}>
                {(fid) => <LocationSelect id={fid} value={locationId} onChange={setLocationId} />}
              </Field>
              <Field label={t('warehouse.relatedDoc')}>
                {(fid) => (
                  <Select
                    id={fid}
                    value={relatedDocId}
                    onChange={(e) => setRelatedDocId(e.target.value)}
                  >
                    <option value="">{t('suppliers.anyPurchase')}</option>
                    {(purchases.data ?? []).map((d) => (
                      <option key={d.documentId} value={d.documentId}>
                        {d.number} · {formatDate(d.documentDate)} · {d.total} {d.currency}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
            <StockLinesEditor
              lines={lines}
              onChange={setLines}
              locationId={locationId || undefined}
            />
            <Field label={t('suppliers.refund')} hint={t('suppliers.refundHint')}>
              {() => <PaymentsEditor rows={refund} onChange={setRefund} />}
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
                {submit.isPending ? t('common.submitting') : t('warehouse.submitDocument')}
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
