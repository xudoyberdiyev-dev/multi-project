'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { documentsApi } from '@/lib/api/endpoints';
import {
  RECEIPT_FORMATS,
  RECEIPT_TYPES,
  type DocumentView as Doc,
  type ReceiptFormat,
  type SaleView,
} from '@multishop/shared/api-types';
import { useAuth } from '@/lib/auth/auth';
import { formatDate, formatDateTime } from '@multishop/shared/format';
import { useI18n } from '@/lib/i18n';
import { formatNumber } from '@multishop/shared/money';
import {
  productLabel,
  useCustomer,
  useLocations,
  useProductsMap,
  useSupplier,
} from '@/lib/queries';
import { useDocumentSubmit } from '@/lib/use-submit';
import { DocLink, ErrorBox, MoneyText } from './common';
import { ConfirmDialog } from './confirm';
import { Badge, Button, Card, Field, Select, Table, Td, Textarea, Th } from './ui';

export function StatusBadge({ status }: { status: Doc['status'] }) {
  const { t } = useI18n();
  return (
    <Badge tone={status === 'POSTED' ? 'green' : 'red'}>
      {t(`enums.documentStatus.${status}`)}
    </Badge>
  );
}

/** GET /sales/{id} (SaleView) → umumiy hujjat ko'rinishi (DocumentDetails uchun). */
export function saleAsDocument(
  s: SaleView,
  /** `GET /documents/{id}` dan: bog'liq hujjatlar (qaytarish, almashtirish, qadoq ochish) va qarz yozuvlari. */
  extra?: Pick<Doc, 'relatedDocuments' | 'ledger'>,
): Doc {
  return {
    id: s.id,
    type: 'SALE',
    number: s.number,
    status: s.status,
    documentDate: s.documentDate,
    customerId: s.customerId,
    supplierId: null,
    currency: s.currency,
    total: s.total,
    locationId: s.locationId,
    toLocationId: null,
    rate: s.rate,
    subtotal: s.subtotal,
    discountTotal: s.discountTotal,
    ...(s.costTotal !== undefined ? { costTotal: s.costTotal } : {}),
    expenseKind: null,
    writeOffReason: null,
    note: s.note,
    relatedDocId: null,
    reversalOfId: null,
    reversedById: s.reversedById,
    createdById: s.createdById,
    createdAt: s.createdAt,
    lines: s.lines.map((l) => ({
      id: l.id,
      productId: l.productId,
      mode: l.mode,
      size: l.size,
      quantity: l.quantity,
      listPrice: l.listPrice,
      unitPrice: l.unitPrice,
      discountAmount: l.discountAmount,
      amount: l.amount,
      ...(l.costAmount !== undefined ? { costAmount: l.costAmount } : {}),
      batchId: null,
      sourceLineId: null,
      isIncoming: false,
    })),
    payments: s.payments,
    saleKind: s.saleKind,
    dueDate: s.dueDate,
    ledger: extra?.ledger ?? [],
    relatedDocuments:
      extra?.relatedDocuments ?? s.packOpenings.map((p) => ({ ...p, type: 'PACK_OPEN' as const })),
  };
}

/**
 * Chek PDF ni yangi oynada ochadi (GET /documents/{id}/receipt, S-26): 80/58 mm lenta yoki A4
 * nakladnoy. Format tanlovi brauzerda eslab qolinadi.
 */
export function ReceiptButton({ documentId }: { documentId: string }) {
  const { t, locale } = useI18n();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [format, setFormat] = useState<ReceiptFormat>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem(RECEIPT_FORMAT_KEY) : null;
    return RECEIPT_FORMATS.includes(saved as ReceiptFormat) ? (saved as ReceiptFormat) : '80';
  });
  return (
    <span className="inline-flex items-center gap-1">
      <Select
        aria-label={t('documents.receiptFormat')}
        className="w-28"
        value={format}
        onChange={(e) => {
          const f = e.target.value as ReceiptFormat;
          setFormat(f);
          localStorage.setItem(RECEIPT_FORMAT_KEY, f);
        }}
      >
        {RECEIPT_FORMATS.map((f) => (
          <option key={f} value={f}>
            {t(`documents.receiptFormats.${f}`)}
          </option>
        ))}
      </Select>
      <Button
        variant="secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const blob = await documentsApi.receipt(documentId, format, locale);
            const url = URL.createObjectURL(blob);
            window.open(url, '_blank', 'noopener');
            setTimeout(() => URL.revokeObjectURL(url), 60_000);
          } catch (e) {
            setError(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        {t('common.receipt')}
      </Button>
      {error ? <ErrorBox error={error} /> : null}
    </span>
  );
}

const RECEIPT_FORMAT_KEY = 'ms.receiptFormat';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="text-sm text-slate-900">{children}</dd>
    </div>
  );
}

/**
 * Hujjat tafsiloti (S-37, S-27): sarlavha, qatorlar, to'lovlar, bog'liq hujjatlar, bekor qilish.
 * `sale` — savdo tafsiloti (to'langan, avans, qarz).
 */
export function DocumentDetails({ doc, sale }: { doc: Doc; sale?: SaleView }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { data: locations = [] } = useLocations();
  const products = useProductsMap(doc.lines.map((l) => l.productId));
  const customer = useCustomer(doc.customerId, can('customer.view'));
  const supplier = useSupplier(doc.supplierId, can('supplier.view'));
  const [cancelOpen, setCancelOpen] = useState(false);
  const [note, setNote] = useState('');

  const cancel = useDocumentSubmit(
    (input: { note: string }, key) => documentsApi.cancel(doc.id, input.note, key),
    () => {
      setCancelOpen(false);
      setNote('');
      void queryClient.invalidateQueries();
    },
  );

  const locName = (id: string | null) => locations.find((l) => l.id === id)?.name ?? '—';
  const hasCost = doc.costTotal !== undefined;
  // Almashtirishda qaytgan va berilgan tovar bitta hujjatda.
  const hasDirection = doc.type === 'EXCHANGE';
  const canCancel =
    can('document.cancel') &&
    doc.status === 'POSTED' &&
    doc.type !== 'REVERSAL' &&
    !doc.reversedById;

  return (
    <div className="flex flex-col gap-4">
      <Card
        title={
          <span className="flex items-center gap-2">
            {t(`enums.documentType.${doc.type}`)} {doc.number} <StatusBadge status={doc.status} />
          </span>
        }
        actions={
          <>
            {RECEIPT_TYPES.includes(doc.type) && can('sale.view') ? (
              <ReceiptButton documentId={doc.id} />
            ) : null}
            {doc.type === 'SALE' && doc.status === 'POSTED' && can('return.create') ? (
              <>
                <Link href={`/sales/${doc.id}/return`}>
                  <Button variant="secondary">{t('sales.return')}</Button>
                </Link>
                <Link href={`/sales/${doc.id}/exchange`}>
                  <Button variant="secondary">{t('sales.exchange')}</Button>
                </Link>
              </>
            ) : null}
            {canCancel ? (
              <Button variant="danger" onClick={() => setCancelOpen(true)}>
                {t('documents.cancel')}
              </Button>
            ) : null}
          </>
        }
      >
        <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Row label={t('common.date')}>{formatDateTime(doc.documentDate)}</Row>
          {doc.saleKind ? (
            <Row label={t('sales.kind')}>{t(`enums.saleKind.${doc.saleKind}`)}</Row>
          ) : null}
          {doc.locationId ? (
            <Row label={doc.toLocationId ? t('warehouse.fromLocation') : t('common.location')}>
              {locName(doc.locationId)}
            </Row>
          ) : null}
          {doc.toLocationId ? (
            <Row label={t('warehouse.toLocation')}>{locName(doc.toLocationId)}</Row>
          ) : null}
          {doc.customerId ? (
            <Row label={t('sales.customer')}>
              <Link
                className="text-indigo-600 hover:underline"
                href={`/customers/${doc.customerId}`}
              >
                {customer.data?.name ?? doc.customerId.slice(0, 8)}
              </Link>
            </Row>
          ) : null}
          {doc.supplierId ? (
            <Row label={t('warehouse.supplier')}>
              <Link
                className="text-indigo-600 hover:underline"
                href={`/suppliers/${doc.supplierId}`}
              >
                {supplier.data?.name ?? doc.supplierId.slice(0, 8)}
              </Link>
            </Row>
          ) : null}
          <Row label={t('common.currency')}>{doc.currency}</Row>
          {doc.currency === 'USD' || doc.rate !== '1.0000' ? (
            <Row label={t('common.rate')}>{formatNumber(doc.rate, 4)}</Row>
          ) : null}
          <Row label={t('documents.subtotal')}>
            <MoneyText value={doc.subtotal} currency={doc.currency} />
          </Row>
          <Row label={t('documents.discountTotal')}>
            <MoneyText value={doc.discountTotal} currency={doc.currency} />
          </Row>
          <Row label={t('common.total')}>
            <MoneyText className="font-semibold" value={doc.total} currency={doc.currency} />
          </Row>
          {hasCost ? (
            <Row label={t('documents.costTotal')}>
              <MoneyText
                value={doc.costTotal}
                currency={doc.type === 'WRITE_OFF' ? 'UZS' : doc.currency}
              />
            </Row>
          ) : null}
          {sale ? (
            <>
              <Row label={t('sales.paid')}>
                <MoneyText value={sale.paid} currency={doc.currency} />
              </Row>
              {sale.advanceUsed && sale.advanceUsed !== '0.00' ? (
                <Row label={t('sales.advanceUsed')}>
                  <MoneyText value={sale.advanceUsed} currency={doc.currency} />
                </Row>
              ) : null}
              <Row label={t('sales.debt')}>
                <MoneyText value={sale.debt} currency={doc.currency} />
              </Row>
              {sale.profit !== undefined ? (
                <Row label={t('customers.profit')}>
                  <MoneyText value={sale.profit} currency={doc.currency} />
                </Row>
              ) : null}
            </>
          ) : null}
          {doc.dueDate ? <Row label={t('documents.dueDate')}>{formatDate(doc.dueDate)}</Row> : null}
          {doc.expenseKind ? (
            <Row label={t('warehouse.expenseKind')}>
              {t(`enums.expenseKind.${doc.expenseKind}`)}
            </Row>
          ) : null}
          {doc.writeOffReason ? (
            <Row label={t('warehouse.reason')}>
              {t(`enums.writeOffReason.${doc.writeOffReason}`)}
            </Row>
          ) : null}
          {doc.relatedDocId ? (
            <Row label={t('documents.related')}>
              <DocLink id={doc.relatedDocId} />
            </Row>
          ) : null}
          {doc.reversalOfId ? (
            <Row label={t('documents.reversalOf')}>
              <DocLink id={doc.reversalOfId} />
            </Row>
          ) : null}
          {doc.reversedById ? (
            <Row label={t('documents.reversedBy')}>
              <DocLink id={doc.reversedById} />
            </Row>
          ) : null}
          {doc.relatedDocuments.length ? (
            <Row label={t('documents.relatedDocuments')}>
              <span className="flex flex-col">
                {doc.relatedDocuments.map((r) => (
                  <span key={r.id}>
                    {t(`enums.documentType.${r.type}`)} <DocLink id={r.id} number={r.number} />
                    {r.status === 'CANCELLED' ? ` (${t('enums.documentStatus.CANCELLED')})` : ''}
                  </span>
                ))}
              </span>
            </Row>
          ) : null}
          {doc.note ? <Row label={t('common.note')}>{doc.note}</Row> : null}
        </dl>
      </Card>

      {doc.lines.length ? (
        <Card title={t('common.lines')}>
          <Table>
            <thead className="bg-slate-50">
              <tr>
                <Th>{t('common.product')}</Th>
                <Th>{t('warehouse.mode')}</Th>
                <Th>{t('common.size')}</Th>
                {hasDirection ? <Th>{t('documents.direction')}</Th> : null}
                <Th className="text-right">{t('common.quantity')}</Th>
                <Th className="text-right">{t('documents.listPrice')}</Th>
                <Th className="text-right">{t('documents.unitPrice')}</Th>
                <Th className="text-right">{t('documents.discount')}</Th>
                <Th className="text-right">{t('common.amount')}</Th>
                {hasCost ? <Th className="text-right">{t('documents.costAmount')}</Th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {doc.lines.map((l) => (
                <tr key={l.id}>
                  <Td className="whitespace-normal">{productLabel(products.get(l.productId))}</Td>
                  <Td>{t(`enums.lineMode.${l.mode}`)}</Td>
                  <Td>{l.size || '—'}</Td>
                  {hasDirection ? (
                    <Td>{t(l.isIncoming ? 'documents.incoming' : 'documents.outgoing')}</Td>
                  ) : null}
                  <Td className="text-right tabular-nums">{l.quantity}</Td>
                  <Td className="text-right">
                    <MoneyText value={l.listPrice} currency={doc.currency} />
                  </Td>
                  <Td className="text-right">
                    <MoneyText value={l.unitPrice} currency={doc.currency} />
                  </Td>
                  <Td className="text-right">
                    <MoneyText value={l.discountAmount} currency={doc.currency} />
                  </Td>
                  <Td className="text-right">
                    <MoneyText value={l.amount} currency={doc.currency} />
                  </Td>
                  {hasCost ? (
                    <Td className="text-right">
                      <MoneyText value={l.costAmount} currency={doc.currency} />
                    </Td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      ) : null}

      {doc.payments.length ? (
        <Card title={t('common.payments')}>
          <Table>
            <thead className="bg-slate-50">
              <tr>
                <Th>{t('common.method')}</Th>
                <Th>{t('common.currency')}</Th>
                <Th className="text-right">{t('common.amount')}</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {doc.payments.map((p) => (
                <tr key={p.id}>
                  <Td>{t(`enums.paymentMethod.${p.method}`)}</Td>
                  <Td>{p.currency}</Td>
                  <Td className="text-right">
                    <MoneyText value={p.amount} currency={p.currency} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      ) : null}

      <ConfirmDialog
        open={cancelOpen}
        title={t('documents.cancel')}
        danger
        busy={cancel.isPending}
        disabled={!note.trim()}
        error={cancel.error}
        confirmLabel={t('documents.cancel')}
        onClose={() => setCancelOpen(false)}
        onConfirm={() => cancel.mutate({ note: note.trim() })}
      >
        <p>{t('documents.cancelConfirm')}</p>
        <Field label={t('documents.cancelReason')}>
          {(id) => <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </ConfirmDialog>
    </div>
  );
}
