'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ErrorBox } from '@/components/common';
import { DocCreated } from '@/components/doc-result';
import {
  StockLinesEditor,
  toStockLines,
  validStockLines,
  type StockLineDraft,
} from '@/components/lines';
import { LocationSelect } from '@/components/pickers';
import { Button, Card, Field, Input, PageHeader, Textarea } from '@/components/ui';
import { warehouseApi } from '@/lib/api/endpoints';
import type { DocumentView, PurchaseReturnInput } from '@/lib/api/types';
import { useI18n } from '@/lib/i18n';
import { useSupplier } from '@/lib/queries';
import { useDocumentSubmit } from '@/lib/use-submit';

/** S-54 Yetkazib beruvchiga qaytarish: joy, qatorlar, bog'liq kirim (ixtiyoriy). */
export default function PurchaseReturnPage() {
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const supplier = useSupplier(id, true);
  const [locationId, setLocationId] = useState('');
  const [relatedDocId, setRelatedDocId] = useState('');
  const [lines, setLines] = useState<StockLineDraft[]>([]);
  const [note, setNote] = useState('');
  const [created, setCreated] = useState<DocumentView | null>(null);
  const submit = useDocumentSubmit(
    (body: PurchaseReturnInput, key: string) => warehouseApi.purchaseReturn(body, key),
    (doc) => {
      setCreated(doc);
      void queryClient.invalidateQueries();
    },
  );
  const canSubmit = !!locationId && validStockLines(lines);
  const send = () =>
    canSubmit &&
    submit.mutate({
      supplierId: id,
      locationId,
      relatedDocId: relatedDocId.trim() || null,
      lines: toStockLines(lines),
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
                  <Input
                    id={fid}
                    value={relatedDocId}
                    onChange={(e) => setRelatedDocId(e.target.value)}
                  />
                )}
              </Field>
            </div>
            <StockLinesEditor
              lines={lines}
              onChange={setLines}
              locationId={locationId || undefined}
            />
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
