'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ErrorBox, MoneyText } from '@/components/common';
import {
  DocCreated,
  emptyPayment,
  paymentRowsValid,
  paymentsSum,
  toPaymentLines,
} from '@/components/doc-result';
import { lineKey } from '@/components/lines';
import {
  CurrencySelect,
  LocationSelect,
  PaymentsEditor,
  ProductSearch,
  SupplierPicker,
  type PaymentRow,
} from '@/components/pickers';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Field,
  Input,
  PageHeader,
  Table,
  Td,
  Textarea,
  Th,
} from '@/components/ui';
import { warehouseApi } from '@/lib/api/endpoints';
import type {
  Currency,
  DocumentView,
  Product,
  PurchaseInput,
  SizeQuantity,
  Supplier,
} from '@multishop/shared/api-types';
import { todayTashkent } from '@multishop/shared/format';
import { useI18n } from '@/lib/i18n';
import {
  cmpMoney,
  isValidMoneyInput,
  mulMoney,
  parseMoneyInput,
  subMoney,
  sumMoney,
} from '@multishop/shared/money';
import { productLabel, usePackConfigs } from '@/lib/queries';
import { useDocumentSubmit } from '@/lib/use-submit';
import { useQueryClient } from '@tanstack/react-query';

interface PurchaseLineDraft {
  key: string;
  product: Product;
  quantity: string;
  unitPrice: string;
  size: string;
  custom: boolean;
  packItems: Array<{ size: string; quantity: string }>;
}

const lineTotal = (l: PurchaseLineDraft) =>
  isValidMoneyInput(l.unitPrice) && /^\d+$/.test(l.quantity)
    ? mulMoney(parseMoneyInput(l.unitPrice)!, l.quantity)
    : '0.00';

/** S-32 Kirim: yetkazib beruvchi, joy, valyuta, qatorlar (qadoq/dona narxi), to'lov, qolgani qarz. */
export default function PurchasePage() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const { data: packConfigs } = usePackConfigs();
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [locationId, setLocationId] = useState('');
  const [currency, setCurrency] = useState<Currency>('USD');
  const [date, setDate] = useState(todayTashkent());
  const [lines, setLines] = useState<PurchaseLineDraft[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([emptyPayment('USD')]);
  const [note, setNote] = useState('');
  const [created, setCreated] = useState<DocumentView | null>(null);

  const submit = useDocumentSubmit(
    (body: PurchaseInput, key: string) => warehouseApi.purchase(body, key),
    (doc) => {
      setCreated(doc);
      void queryClient.invalidateQueries();
    },
  );

  const reset = () => {
    setLines([]);
    setPayments([emptyPayment(currency)]);
    setNote('');
    setCreated(null);
    submit.reset();
  };

  const update = (key: string, patch: Partial<PurchaseLineDraft>) =>
    setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const total = sumMoney(lines.map(lineTotal));
  const paid = paymentsSum(payments);
  const overpaid = cmpMoney(paid, total) > 0;
  const linesValid =
    lines.length > 0 &&
    lines.every(
      (l) =>
        /^[1-9]\d{0,6}$/.test(l.quantity) &&
        isValidMoneyInput(l.unitPrice) &&
        (l.product.unitKind === 'PACKED'
          ? !l.custom ||
            (l.packItems.length > 0 &&
              l.packItems.every((i) => i.size.trim() && /^[1-9]\d{0,3}$/.test(i.quantity)))
          : true),
    );
  const canSubmit =
    !!supplier && !!locationId && linesValid && paymentRowsValid(payments) && !overpaid;

  const send = () => {
    if (!supplier || !canSubmit) return;
    const body: PurchaseInput = {
      supplierId: supplier.id,
      locationId,
      currency,
      documentDate: date,
      lines: lines.map((l) =>
        l.product.unitKind === 'PACKED'
          ? {
              productId: l.product.id,
              mode: 'FULL_PACK',
              quantity: Number.parseInt(l.quantity, 10),
              unitPrice: parseMoneyInput(l.unitPrice)!,
              ...(l.custom
                ? {
                    packItems: l.packItems.map(
                      (i): SizeQuantity => ({
                        size: i.size.trim(),
                        quantity: Number.parseInt(i.quantity, 10),
                      }),
                    ),
                  }
                : {}),
            }
          : {
              productId: l.product.id,
              mode: 'PIECE',
              quantity: Number.parseInt(l.quantity, 10),
              unitPrice: parseMoneyInput(l.unitPrice)!,
              size: l.size.trim(),
            },
      ),
      payments: toPaymentLines(payments, currency),
      note: note.trim() || null,
    };
    submit.mutate(body);
  };

  if (created) {
    return (
      <div className="max-w-3xl">
        <PageHeader title={t('warehouse.purchaseTitle')} />
        <DocCreated
          doc={created}
          onNew={reset}
          extra={
            <Link
              href={`/warehouse/expense?relatedDocId=${created.id}&currency=${created.currency}`}
            >
              <Button size="sm" variant="secondary">
                {t('warehouse.addExpense')}
              </Button>
            </Link>
          }
        />
        <p className="mt-3 text-sm text-slate-600">{t('warehouse.expenseAfterPurchase')}</p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title={t('warehouse.purchaseTitle')} />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title={t('common.lines')}>
          <div className="mb-3 grid gap-3 sm:grid-cols-2">
            <Field label={t('warehouse.supplier')}>
              {() => <SupplierPicker value={supplier} onChange={setSupplier} />}
            </Field>
            <Field label={t('common.location')}>
              {(id) => <LocationSelect id={id} value={locationId} onChange={setLocationId} />}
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
            <Field label={t('warehouse.documentDate')}>
              {(id) => (
                <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              )}
            </Field>
          </div>
          <ProductSearch
            onSelect={(p) => {
              const sizes =
                p.unitKind === 'PIECE' ? p.sizes.filter((s) => s.isActive).map((s) => s.size) : [];
              const cfg = packConfigs?.find((c) => c.id === p.packConfigId);
              setLines([
                ...lines,
                {
                  key: lineKey(),
                  product: p,
                  quantity: '1',
                  unitPrice: '',
                  size: sizes.length === 1 ? sizes[0]! : '',
                  custom: false,
                  packItems:
                    cfg?.items.map((i) => ({ size: i.size, quantity: String(i.quantity) })) ?? [],
                },
              ]);
            }}
          />
          {lines.length ? (
            <div className="mt-3">
              <Table>
                <thead className="bg-slate-50">
                  <tr>
                    <Th>{t('common.product')}</Th>
                    <Th>{t('common.size')}</Th>
                    <Th>{t('common.quantity')}</Th>
                    <Th>{t('common.price')}</Th>
                    <Th className="text-right">{t('warehouse.lineTotal')}</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.map((l) => {
                    const packed = l.product.unitKind === 'PACKED';
                    const sizes = l.product.sizes.filter((s) => s.isActive).map((s) => s.size);
                    return (
                      <tr key={l.key} className="align-top">
                        <Td className="whitespace-normal">
                          <div>{productLabel(l.product)}</div>
                          <div className="text-xs text-slate-500">
                            {t(`enums.lineMode.${packed ? 'FULL_PACK' : 'PIECE'}`)}
                          </div>
                          {packed ? (
                            <div className="mt-1">
                              <Checkbox
                                label={t('warehouse.customComposition')}
                                checked={l.custom}
                                onChange={(v) => update(l.key, { custom: v })}
                              />
                              {l.custom ? (
                                <PackItemsEditor
                                  items={l.packItems}
                                  onChange={(items) => update(l.key, { packItems: items })}
                                />
                              ) : null}
                            </div>
                          ) : null}
                        </Td>
                        <Td>
                          {packed ? (
                            '—'
                          ) : sizes.length ? (
                            <select
                              aria-label={t('common.size')}
                              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                              value={l.size}
                              onChange={(e) => update(l.key, { size: e.target.value })}
                            >
                              {sizes.map((s) => (
                                <option key={s} value={s}>
                                  {s || '—'}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <Input
                              aria-label={t('common.size')}
                              className="w-24"
                              value={l.size}
                              onChange={(e) => update(l.key, { size: e.target.value })}
                            />
                          )}
                        </Td>
                        <Td>
                          <Input
                            aria-label={t('common.quantity')}
                            className="w-20"
                            inputMode="numeric"
                            value={l.quantity}
                            onChange={(e) =>
                              update(l.key, { quantity: e.target.value.replace(/\D/g, '') })
                            }
                          />
                        </Td>
                        <Td>
                          <Input
                            aria-label={
                              packed ? t('warehouse.unitPricePack') : t('warehouse.unitPricePiece')
                            }
                            placeholder={
                              packed ? t('warehouse.unitPricePack') : t('warehouse.unitPricePiece')
                            }
                            className="w-32"
                            inputMode="decimal"
                            value={l.unitPrice}
                            onChange={(e) => update(l.key, { unitPrice: e.target.value })}
                          />
                        </Td>
                        <Td className="text-right">
                          <MoneyText value={lineTotal(l)} currency={currency} />
                        </Td>
                        <Td>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setLines(lines.filter((x) => x.key !== l.key))}
                          >
                            ✕
                          </Button>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
          ) : null}
        </Card>
        <Card title={t('common.payments')}>
          <div className="flex flex-col gap-3">
            <p className="text-lg font-semibold">
              {t('common.total')}: <MoneyText value={total} currency={currency} />
            </p>
            <PaymentsEditor rows={payments} onChange={setPayments} fixedCurrency={currency} />
            <dl className="grid grid-cols-2 gap-1 text-sm">
              <dt className="text-slate-500">{t('warehouse.paidNow')}</dt>
              <dd className="text-right">
                <MoneyText value={paid} currency={currency} />
              </dd>
              <dt className="text-slate-500">{t('warehouse.debtToSupplier')}</dt>
              <dd className="text-right font-medium text-red-700">
                <MoneyText value={overpaid ? '0' : subMoney(total, paid)} currency={currency} />
              </dd>
            </dl>
            {overpaid ? <Alert tone="amber">{t('warehouse.paymentExceeds')}</Alert> : null}
            <Field label={t('common.note')}>
              {(id) => (
                <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
              )}
            </Field>
            {submit.error ? <ErrorBox error={submit.error} onRetry={send} /> : null}
            <Button onClick={send} disabled={!canSubmit || submit.isPending}>
              {submit.isPending ? t('common.submitting') : t('warehouse.submitDocument')}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

function PackItemsEditor({
  items,
  onChange,
}: {
  items: Array<{ size: string; quantity: string }>;
  onChange: (items: Array<{ size: string; quantity: string }>) => void;
}) {
  const { t } = useI18n();
  const update = (i: number, patch: Partial<{ size: string; quantity: string }>) =>
    onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  return (
    <div className="mt-2 flex flex-col gap-1">
      <span className="text-xs text-slate-500">{t('warehouse.packItems')}</span>
      {items.map((it, i) => (
        <div key={i} className="flex items-center gap-1">
          <Input
            aria-label={t('common.size')}
            className="w-20"
            value={it.size}
            onChange={(e) => update(i, { size: e.target.value })}
          />
          <span>×</span>
          <Input
            aria-label={t('common.quantity')}
            className="w-16"
            inputMode="numeric"
            value={it.quantity}
            onChange={(e) => update(i, { quantity: e.target.value.replace(/\D/g, '') })}
          />
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onChange(items.filter((_, j) => j !== i))}
          >
            ✕
          </Button>
        </div>
      ))}
      <div>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onChange([...items, { size: '', quantity: '' }])}
        >
          + {t('catalog.addSize')}
        </Button>
      </div>
    </div>
  );
}
