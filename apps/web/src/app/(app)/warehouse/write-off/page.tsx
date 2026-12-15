'use client';

import { useQueryClient } from '@tanstack/react-query';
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
import { Button, Card, Field, Input, PageHeader, Select, Textarea } from '@/components/ui';
import { warehouseApi } from '@/lib/api/endpoints';
import type { DocumentView, WriteOffInput, WriteOffReason } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { useDocumentSubmit } from '@/lib/use-submit';

const REASONS: WriteOffReason[] = ['DAMAGED', 'LOST', 'OTHER'];

/** S-35 Brak va yo'qotish. */
export default function WriteOffPage() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [locationId, setLocationId] = useState('');
  const [reason, setReason] = useState<WriteOffReason>('DAMAGED');
  const [relatedDocId, setRelatedDocId] = useState('');
  const [lines, setLines] = useState<StockLineDraft[]>([]);
  const [note, setNote] = useState('');
  const [created, setCreated] = useState<DocumentView | null>(null);
  const submit = useDocumentSubmit(
    (body: WriteOffInput, key: string) => warehouseApi.writeOff(body, key),
    (doc) => {
      setCreated(doc);
      void queryClient.invalidateQueries();
    },
  );
  const canSubmit = !!locationId && validStockLines(lines);
  const send = () =>
    canSubmit &&
    submit.mutate({
      locationId,
      writeOffReason: reason,
      relatedDocId: relatedDocId.trim() || null,
      lines: toStockLines(lines),
      note: note.trim() || null,
    });

  if (created) {
    return (
      <div className="max-w-3xl">
        <PageHeader title={t('warehouse.writeOffTitle')} />
        <DocCreated
          doc={created}
          onNew={() => {
            setLines([]);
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
    <div className="max-w-4xl">
      <PageHeader title={t('warehouse.writeOffTitle')} />
      <Card>
        <div className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t('common.location')}>
              {(id) => <LocationSelect id={id} value={locationId} onChange={setLocationId} />}
            </Field>
            <Field label={t('warehouse.reason')}>
              {(id) => (
                <Select
                  id={id}
                  value={reason}
                  onChange={(e) => setReason(e.target.value as WriteOffReason)}
                >
                  {REASONS.map((r) => (
                    <option key={r} value={r}>
                      {t(`enums.writeOffReason.${r}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t('warehouse.relatedDoc')}>
              {(id) => (
                <Input
                  id={id}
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
            {(id) => (
              <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            )}
          </Field>
          {submit.error ? <ErrorBox error={submit.error} onRetry={send} /> : null}
          <div>
            <Button variant="danger" onClick={send} disabled={!canSubmit || submit.isPending}>
              {submit.isPending ? t('common.submitting') : t('warehouse.submitDocument')}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
