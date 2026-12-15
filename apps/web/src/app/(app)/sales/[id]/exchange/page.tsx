'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ErrorBox } from '@/components/common';
import { DocCreated } from '@/components/doc-result';
import { ProductSearch } from '@/components/pickers';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Field,
  PageHeader,
  Spinner,
  Table,
  Td,
  Textarea,
  Th,
} from '@/components/ui';
import { salesApi } from '@/lib/api/endpoints';
import type { DocumentView, ExchangeInput, Product } from '@multishop/shared/api-types';
import { useAuth } from '@/lib/auth/auth';
import { useI18n } from '@/lib/i18n';
import { productLabel } from '@/lib/queries';
import { addItem, buildLines, itemQuantity, type CartItem } from '@multishop/shared/sale/cart';
import { useDocumentSubmit } from '@/lib/use-submit';
import { AddItemPanel } from '../../new/add-item';
import {
  ReturnLinesTable,
  returnQtyValid,
  toReturnLines,
  type ReturnQty,
} from '../../return-lines';

/** S-29 Almashtirish: qaytariladigan qatorlar + bir xil narxdagi yangi tovarlar. */
export default function ExchangePage() {
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const sale = useQuery({ queryKey: ['sale', id], queryFn: () => salesApi.get(id) });
  const [qty, setQty] = useState<ReturnQty>({});
  const [items, setItems] = useState<CartItem[]>([]);
  const [selected, setSelected] = useState<Product | null>(null);
  const [note, setNote] = useState('');
  const [allowPackOpening, setAllowPackOpening] = useState(false);
  const [created, setCreated] = useState<DocumentView | null>(null);
  const submit = useDocumentSubmit(
    (body: ExchangeInput, key: string) => salesApi.exchange(body, key),
    (doc) => {
      setCreated(doc);
      void queryClient.invalidateQueries();
    },
  );
  const s = sale.data;
  const returnLines = s ? toReturnLines(s.lines, qty) : [];
  const canSubmit =
    !!s && returnLines.length > 0 && items.length > 0 && returnQtyValid(s.lines, qty);
  const send = () =>
    s &&
    canSubmit &&
    submit.mutate({
      saleId: s.id,
      returnLines,
      // Almashtirishda chegirma yo'q (backend 400 qaytaradi) — faqat tovar va miqdor.
      newLines: buildLines(items.map((i) => ({ ...i, discount: '' }))),
      allowPackOpening,
      note: note.trim() || null,
    });

  return (
    <div className="max-w-5xl">
      <PageHeader
        title={s ? t('sales.exchangeTitle', { number: s.number }) : t('sales.exchange')}
        subtitle={t('sales.exchangeHint')}
      />
      {sale.isLoading ? <Spinner label={t('common.loading')} /> : null}
      {sale.error ? <ErrorBox error={sale.error} onRetry={() => void sale.refetch()} /> : null}
      {created ? <DocCreated doc={created} onNew={() => history.back()} /> : null}
      {s && !created ? (
        <div className="flex flex-col gap-4">
          <Card title={t('sales.return')}>
            <ReturnLinesTable sale={s} qty={qty} onChange={setQty} />
          </Card>
          <Card title={t('sales.newGoods')}>
            <div className="flex flex-col gap-3">
              {s.locationId ? null : <Alert tone="amber">{t('stock.chooseLocation')}</Alert>}
              <ProductSearch locationId={s.locationId ?? undefined} onSelect={setSelected} />
              {selected && s.locationId ? (
                <AddItemPanel
                  key={selected.id}
                  product={selected}
                  locationId={s.locationId}
                  onAdd={(item) => setItems(addItem(items, item))}
                  onClose={() => setSelected(null)}
                />
              ) : null}
              {items.length ? (
                <Table>
                  <thead className="bg-slate-50">
                    <tr>
                      <Th>{t('common.product')}</Th>
                      <Th>{t('warehouse.mode')}</Th>
                      <Th className="text-right">{t('common.quantity')}</Th>
                      <Th />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((i) => (
                      <tr key={i.key}>
                        <Td>{productLabel(i.product)}</Td>
                        <Td>
                          {t(`enums.lineMode.${i.mode}`)}
                          {i.mode === 'UNIT' || i.mode === 'PIECE' ? ` (${i.size || '—'})` : ''}
                        </Td>
                        <Td className="text-right tabular-nums">{itemQuantity(i)}</Td>
                        <Td>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setItems(items.filter((x) => x.key !== i.key))}
                          >
                            ✕
                          </Button>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              ) : null}
              {can('pack.open') ? (
                <Checkbox
                  label={t('sales.confirmPackOpen')}
                  checked={allowPackOpening}
                  onChange={setAllowPackOpening}
                />
              ) : null}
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
                  {submit.isPending ? t('common.submitting') : t('sales.exchangeSubmit')}
                </Button>
              </div>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
