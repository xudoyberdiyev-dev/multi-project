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
import { Alert, Button, Card, Field, PageHeader, Textarea } from '@/components/ui';
import { warehouseApi } from '@/lib/api/endpoints';
import type { DocumentView, TransferInput } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { useDocumentSubmit } from '@/lib/use-submit';

/** S-33 Ko'chirish: ombor ↔ do'kon. */
export default function TransferPage() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [lines, setLines] = useState<StockLineDraft[]>([]);
  const [note, setNote] = useState('');
  const [created, setCreated] = useState<DocumentView | null>(null);
  const submit = useDocumentSubmit(
    (body: TransferInput, key: string) => warehouseApi.transfer(body, key),
    (doc) => {
      setCreated(doc);
      void queryClient.invalidateQueries();
    },
  );
  const canSubmit = !!from && !!to && from !== to && validStockLines(lines);
  const send = () =>
    canSubmit &&
    submit.mutate({
      locationId: from,
      toLocationId: to,
      lines: toStockLines(lines),
      note: note.trim() || null,
    });

  if (created) {
    return (
      <div className="max-w-3xl">
        <PageHeader title={t('warehouse.transferTitle')} />
        <DocCreated
          doc={created}
          onNew={() => {
            setLines([]);
            setNote('');
            setCreated(null);
            submit.reset();
          }}
        />
      </div>
    );
  }
  return (
    <div className="max-w-4xl">
      <PageHeader title={t('warehouse.transferTitle')} subtitle={t('warehouse.transferHint')} />
      <Card>
        <div className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('warehouse.fromLocation')}>
              {(id) => <LocationSelect id={id} value={from} onChange={setFrom} />}
            </Field>
            <Field label={t('warehouse.toLocation')}>
              {(id) => <LocationSelect id={id} value={to} onChange={setTo} />}
            </Field>
          </div>
          {from && from === to ? <Alert tone="warning">{t('warehouse.sameLocation')}</Alert> : null}
          <StockLinesEditor lines={lines} onChange={setLines} locationId={from || undefined} />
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
