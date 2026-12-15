'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorBox, MoneyText, SuccessBox, useDebounced } from '@/components/common';
import { DataTable, useCursorList } from '@/components/list';
import {
  CategorySelect,
  CurrencySelect,
  CustomerPicker,
  LocationSelect,
  ProductSearch,
} from '@/components/pickers';
import { ReceiptButton } from '@/components/document-view';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Field,
  Input,
  PageHeader,
  Select,
  Spinner,
  Table,
  Td,
  Textarea,
  Th,
} from '@/components/ui';
import { catalogApi, salesApi } from '@/lib/api/endpoints';
import {
  PAYMENT_METHODS,
  type Customer,
  type PaymentMethod,
  type Product,
  type SaleInput,
  type SaleView,
} from '@multishop/shared/api-types';
import { useAuth } from '@/lib/auth/auth';
import { useI18n } from '@/lib/i18n';
import { formatMoney, isValidMoneyInput, isZero } from '@multishop/shared/money';
import { productLabel, useLocations, useProductsMap } from '@/lib/queries';
import {
  addItem,
  buildSaleRequest,
  emptyDraft,
  fillRemaining,
  itemQuantity,
  packOpeningState,
  validatePaymentSplit,
  type CartItem,
  type SaleDraft,
} from '@multishop/shared/sale/cart';
import { resolveBarcodeScan } from '@multishop/shared/sale/scan';
import { lineKey } from '@/components/lines';
import { lookupOrNull } from '@/lib/barcodes';
import { useDocumentSubmit } from '@/lib/use-submit';
import { AddItemPanel } from './add-item';

/**
 * S-21..S-25 Tezkor savdo: tovar qidirish yoki kategoriyadan tanlash, savat, har o'zgarishda
 * `POST /sales/preview`, chegirma, qadoq ochish tasdig'i, to'lovni usullarga bo'lish, qarz.
 */
export default function NewSalePage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { data: locations = [] } = useLocations();
  const [draft, setDraft] = useState<SaleDraft>(() => emptyDraft());
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [selected, setSelected] = useState<Product | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [created, setCreated] = useState<SaleView | null>(null);
  const [scanNote, setScanNote] = useState<{ tone: 'success' | 'warning'; text: string } | null>(
    null,
  );

  // Joy tanlanmagan bo'lsa: chakana — do'kon, ulgurji — ombor (S-21).
  const defaultLocation = (kind: SaleDraft['saleKind']) =>
    locations.find((l) => l.isActive && l.type === (kind === 'WHOLESALE' ? 'WAREHOUSE' : 'STORE'))
      ?.id ?? '';
  const locationId = draft.locationId || defaultLocation(draft.saleKind);
  const effective: SaleDraft = { ...draft, locationId, customerId: customer?.id ?? null };
  const patch = (p: Partial<SaleDraft>) => setDraft((d) => ({ ...d, ...p }));
  const patchItems = (items: CartItem[]) =>
    setDraft((d) => ({ ...d, items, allowPackOpening: false }));

  const request = buildSaleRequest(effective);
  // Preview qadoq ochish tasdig'isiz: tasdiq faqat yuborishda (aks holda har bosishda qayta hisob).
  const previewBody = JSON.stringify({ ...request, allowPackOpening: false });
  const previewKey = useDebounced(previewBody, 250);
  const preview = useQuery({
    queryKey: ['sale-preview', previewKey],
    queryFn: ({ signal }) => salesApi.preview(JSON.parse(previewKey) as SaleInput, signal),
    enabled: !!locationId && draft.items.length > 0,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 0,
  });
  const pv = draft.items.length ? preview.data : undefined;
  const stale = preview.isFetching || previewKey !== previewBody;

  // Preview qatorlari savat qatorlari bilan bir xil tartibda (`lineIndex` = savat indeksi).
  const lineAmount = (i: number) => {
    const l = pv?.lines.find((x) => x.lineIndex === i);
    return l ? { amount: l.amount, belowCost: l.belowCost } : null;
  };

  const split = validatePaymentSplit({
    total: pv?.total ?? '0',
    advanceUsed: pv?.advanceUsed ?? '0',
    payments: draft.payments,
    customerId: customer?.id ?? null,
    saleKind: draft.saleKind,
    hasItems: draft.items.length > 0,
  });
  const packState = packOpeningState(pv?.packOpenings ?? []);
  const packProducts = useProductsMap([
    ...(pv?.packOpenings.map((p) => p.productId) ?? []),
    ...(pv?.shortages.map((s) => s.productId) ?? []),
  ]);
  const canDiscount = can('discount.give');
  const blocked =
    !pv ||
    stale ||
    !split.ok ||
    !pv.ok ||
    pv.shortages.length > 0 ||
    packState.forbidden ||
    (packState.needsConfirmation && !draft.allowPackOpening) ||
    !isValidMoneyInput(draft.discount || '0') ||
    draft.items.some((i) => !isValidMoneyInput(i.discount || '0'));

  const submit = useDocumentSubmit(
    (body: SaleInput, key: string) => salesApi.create(body, key),
    (doc) => {
      setCreated(doc);
      void queryClient.invalidateQueries();
    },
  );
  const send = () => {
    if (blocked) return;
    submit.mutate(buildSaleRequest(effective));
  };
  /**
   * Skaner (Sprint 6): Enter bosilganda kod aniq shtrix-kod bo'lsa — tovar savatga darhol qo'shiladi
   * (1 qadoq / juft / dona) yoki usul tanlash oynasi ochiladi. Shtrix-kod bo'lmasa — oddiy qidiruv.
   */
  const onScan = async (raw: string): Promise<boolean> => {
    setScanNote(null);
    try {
      const r = await resolveBarcodeScan(
        raw,
        (code) => lookupOrNull(code, catalogApi.productByBarcode),
        lineKey(),
      );
      if (r.kind === 'item') {
        setDraft((d) => ({ ...d, items: addItem(d.items, r.item), allowPackOpening: false }));
        setScanNote({
          tone: 'success',
          text: t('sales.scanAdded', { name: productLabel(r.lookup.product) }),
        });
        return true;
      }
      if (r.kind === 'product') {
        setSelected(r.product);
        setScanNote({ tone: 'warning', text: t('sales.scanChoose') });
        return true;
      }
      if (r.kind === 'notFound') {
        setScanNote({ tone: 'warning', text: t('sales.scanNotFound', { code: r.code }) });
      }
    } catch {
      // Tarmoq/huquq xatosi — oddiy qidiruv natijalari ko'rinib turadi.
    }
    return false;
  };

  const newSale = () => {
    setDraft(emptyDraft(draft.locationId, draft.saleKind));
    setCustomer(null);
    setCreated(null);
    submit.reset();
  };

  const errorText: Record<string, string> = {
    OVERPAID: t('sales.errOverpaid'),
    CUSTOMER_REQUIRED: t('sales.errCustomer'),
    INVALID_AMOUNT: t('sales.errInvalid'),
    EMPTY_CART: t('sales.errEmpty'),
  };

  if (created) {
    return (
      <div className="max-w-2xl">
        <PageHeader title={t('sales.newTitle')} />
        <SuccessBox
          actions={
            <div className="flex flex-wrap gap-2">
              <ReceiptButton documentId={created.id} />
              <Link href={`/sales/${created.id}`}>
                <Button size="sm" variant="secondary">
                  {t('common.viewDocument')}
                </Button>
              </Link>
              <Button size="sm" onClick={newSale}>
                {t('sales.newSaleAgain')}
              </Button>
            </div>
          }
        >
          {t('sales.success', { number: created.number })}
        </SuccessBox>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title={t('sales.newTitle')} />
      <div className="grid gap-4 xl:grid-cols-5">
        <div className="flex flex-col gap-4 xl:col-span-2">
          <Card>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('sales.kind')}>
                {() => (
                  <div className="flex gap-1">
                    {(['RETAIL', 'WHOLESALE'] as const).map((k) => (
                      <Button
                        key={k}
                        variant={draft.saleKind === k ? 'primary' : 'secondary'}
                        onClick={() => patch({ saleKind: k })}
                      >
                        {t(`enums.saleKind.${k}`)}
                      </Button>
                    ))}
                  </div>
                )}
              </Field>
              <Field label={t('common.currency')}>
                {(id) => (
                  <CurrencySelect
                    id={id}
                    value={draft.currency}
                    onChange={(c) => patch({ currency: c })}
                  />
                )}
              </Field>
              <Field label={t('common.location')} hint={t('sales.kindDefaultLocation')}>
                {(id) => (
                  <LocationSelect
                    id={id}
                    value={locationId}
                    onChange={(v) => patch({ locationId: v, allowPackOpening: false })}
                  />
                )}
              </Field>
              <Field label={t('sales.customer')}>
                {() => (
                  <CustomerPicker
                    value={customer}
                    onChange={(c) => {
                      setCustomer(c);
                      if (c)
                        patch({ saleKind: c.type === 'WHOLESALE' ? 'WHOLESALE' : draft.saleKind });
                    }}
                  />
                )}
              </Field>
            </div>
          </Card>
          <Card title={t('sales.products')}>
            <div className="flex flex-col gap-3">
              <ProductSearch
                locationId={locationId || undefined}
                categoryId={categoryId || undefined}
                onSelect={setSelected}
                onScan={onScan}
              />
              <p className="text-xs text-text-2">{t('sales.scanHint')}</p>
              {scanNote ? <Alert tone={scanNote.tone}>{scanNote.text}</Alert> : null}
              <Field label={t('sales.byCategory')}>
                {(id) => (
                  <CategorySelect id={id} value={categoryId} onChange={setCategoryId} allowAll />
                )}
              </Field>
              {selected ? (
                <AddItemPanel
                  key={selected.id}
                  product={selected}
                  locationId={locationId}
                  onAdd={(item) => patchItems(addItem(draft.items, item))}
                  onClose={() => setSelected(null)}
                />
              ) : categoryId ? (
                <CategoryProducts categoryId={categoryId} onPick={setSelected} />
              ) : null}
            </div>
          </Card>
        </div>

        <div className="flex flex-col gap-4 xl:col-span-3">
          <Card
            title={t('sales.cart')}
            actions={preview.isFetching ? <Spinner label={t('sales.calculating')} /> : null}
          >
            {draft.items.length ? (
              <Table>
                <thead className="bg-bg">
                  <tr>
                    <Th>{t('common.product')}</Th>
                    <Th>{t('sales.howToSell')}</Th>
                    <Th className="text-right">{t('common.quantity')}</Th>
                    {canDiscount ? <Th>{t('sales.lineDiscount')}</Th> : null}
                    <Th className="text-right">{t('common.amount')}</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {draft.items.map((item, i) => {
                    const a = lineAmount(i);
                    return (
                      <tr key={item.key}>
                        <Td className="whitespace-normal">
                          {productLabel(item.product)}
                          {a?.belowCost ? (
                            <span className="ml-2">
                              <Badge tone="warning">{t('sales.belowCost')}</Badge>
                            </span>
                          ) : null}
                        </Td>
                        <Td className="whitespace-normal">
                          {t(`enums.lineMode.${item.mode}`)}
                          {item.mode === 'HALF_PACK'
                            ? `: ${item.sizes.map((s) => `${s.size}×${s.quantity}`).join(', ')}`
                            : item.mode === 'FULL_PACK'
                              ? ''
                              : item.size
                                ? ` (${item.size})`
                                : ''}
                        </Td>
                        <Td className="text-right">
                          {item.mode === 'HALF_PACK' ? (
                            itemQuantity(item)
                          ) : (
                            <Input
                              aria-label={t('common.quantity')}
                              className="w-20 text-right"
                              inputMode="numeric"
                              value={String(item.quantity)}
                              onChange={(e) => {
                                const n = Number.parseInt(e.target.value.replace(/\D/g, ''), 10);
                                patchItems(
                                  draft.items.map((x) =>
                                    x.key === item.key && x.mode !== 'HALF_PACK'
                                      ? { ...x, quantity: n > 0 ? n : 1 }
                                      : x,
                                  ),
                                );
                              }}
                            />
                          )}
                        </Td>
                        {canDiscount ? (
                          <Td>
                            <Input
                              aria-label={t('sales.lineDiscount')}
                              className="w-28"
                              inputMode="decimal"
                              placeholder="0"
                              value={item.discount}
                              onChange={(e) =>
                                patchItems(
                                  draft.items.map((x) =>
                                    x.key === item.key ? { ...x, discount: e.target.value } : x,
                                  ),
                                )
                              }
                            />
                          </Td>
                        ) : null}
                        <Td className="text-right">
                          {a ? <MoneyText value={a.amount} currency={draft.currency} /> : '…'}
                        </Td>
                        <Td>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              patchItems(draft.items.filter((x) => x.key !== item.key))
                            }
                          >
                            ✕
                          </Button>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            ) : (
              <p className="py-6 text-center text-sm text-text-2">{t('sales.cartEmpty')}</p>
            )}
          </Card>

          {preview.error && draft.items.length ? (
            <ErrorBox error={preview.error} onRetry={() => void preview.refetch()} />
          ) : null}

          {pv?.shortages.length ? (
            <Alert tone="danger" title={t('sales.shortages')}>
              <ul className="list-disc pl-5">
                {pv.shortages.map((s, i) => (
                  <li key={i}>
                    {t('errors.stockLine', {
                      product:
                        productLabel(packProducts.get(s.productId)) || s.productId.slice(0, 8),
                      size: s.size || '—',
                      requested: s.requested,
                      available: s.available,
                    })}
                  </li>
                ))}
              </ul>
            </Alert>
          ) : null}

          {pv?.packOpenings.length ? (
            <Alert
              tone={packState.needsConfirmation ? 'warning' : 'primary'}
              title={t('sales.packOpenings')}
            >
              <ul className="mb-2 list-disc pl-5">
                {pv.packOpenings.map((p) => (
                  <li key={`${p.lineIndex}-${p.size}`}>
                    {t(
                      p.mode === 'HALF_PACK'
                        ? 'sales.halfPackOpeningLine'
                        : 'sales.packOpeningLine',
                      {
                        product:
                          productLabel(packProducts.get(p.productId)) || p.productId.slice(0, 8),
                        count: p.packs,
                        size: p.size || '—',
                      },
                    )}
                  </li>
                ))}
              </ul>
              {!packState.needsConfirmation ? null : packState.forbidden ? (
                <p>{t('sales.packOpenForbidden')}</p>
              ) : (
                <Checkbox
                  label={t('sales.confirmPackOpen')}
                  checked={draft.allowPackOpening}
                  onChange={(v) => patch({ allowPackOpening: v })}
                />
              )}
            </Alert>
          ) : null}

          {pv?.belowCostLines.length ? (
            <Alert tone="warning">{t('sales.belowCostWarning')}</Alert>
          ) : null}

          <Card>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-2 text-sm">
                <Row label={t('sales.subtotal')} value={pv?.subtotal} currency={draft.currency} />
                {canDiscount ? (
                  <Field
                    label={t('sales.saleDiscount')}
                    error={
                      draft.discount && !isValidMoneyInput(draft.discount)
                        ? t('common.invalidMoney')
                        : null
                    }
                  >
                    {(id) => (
                      <Input
                        id={id}
                        inputMode="decimal"
                        placeholder="0"
                        value={draft.discount}
                        onChange={(e) => patch({ discount: e.target.value })}
                      />
                    )}
                  </Field>
                ) : null}
                <Row
                  label={t('sales.discount')}
                  value={pv?.discountTotal}
                  currency={draft.currency}
                />
                <Row label={t('sales.total')} value={pv?.total} currency={draft.currency} strong />
                {pv && !isZero(pv.advanceAvailable) ? (
                  <p className="text-xs text-text-2">
                    {t('sales.advanceAvailable', {
                      amount: formatMoney(pv.advanceAvailable, draft.currency, {
                        UZS: t('enums.currency.UZS'),
                        USD: t('enums.currency.USD'),
                      }),
                    })}
                  </p>
                ) : null}
                <Row
                  label={t('sales.advanceUsed')}
                  value={pv?.advanceUsed}
                  currency={draft.currency}
                />
                <Row label={t('sales.paid')} value={split.paid} currency={draft.currency} />
                <Row
                  label={t('sales.debt')}
                  value={split.debt}
                  currency={draft.currency}
                  danger={!isZero(split.debt)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <p className="text-xs font-medium text-text-2">{t('common.payments')}</p>
                {draft.payments.map((p, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <Select
                      aria-label={t('common.method')}
                      className="w-36"
                      value={p.method}
                      onChange={(e) =>
                        patch({
                          payments: draft.payments.map((x, j) =>
                            j === i ? { ...x, method: e.target.value as PaymentMethod } : x,
                          ),
                        })
                      }
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {t(`enums.paymentMethod.${m}`)}
                        </option>
                      ))}
                    </Select>
                    <Input
                      aria-label={t('common.amount')}
                      className="w-32"
                      inputMode="decimal"
                      placeholder="0"
                      value={p.amount}
                      onChange={(e) =>
                        patch({
                          payments: draft.payments.map((x, j) =>
                            j === i ? { ...x, amount: e.target.value } : x,
                          ),
                        })
                      }
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!pv}
                      onClick={() =>
                        pv &&
                        patch({
                          payments: fillRemaining(draft.payments, i, pv.total, pv.advanceUsed),
                        })
                      }
                    >
                      {t('sales.fillRemaining')}
                    </Button>
                    {draft.payments.length > 1 ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          patch({ payments: draft.payments.filter((_, j) => j !== i) })
                        }
                      >
                        ✕
                      </Button>
                    ) : null}
                  </div>
                ))}
                {draft.payments.length < PAYMENT_METHODS.length ? (
                  <div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        patch({
                          payments: [
                            ...draft.payments,
                            {
                              method:
                                PAYMENT_METHODS.find(
                                  (m) => !draft.payments.some((x) => x.method === m),
                                ) ?? 'CASH',
                              amount: '',
                            },
                          ],
                        })
                      }
                    >
                      + {t('common.addPayment')}
                    </Button>
                  </div>
                ) : null}
                {!isZero(split.debt) && customer ? (
                  <Field label={t('sales.dueDate')}>
                    {(id) => (
                      <Input
                        id={id}
                        type="date"
                        value={draft.dueDate ?? ''}
                        onChange={(e) => patch({ dueDate: e.target.value || null })}
                      />
                    )}
                  </Field>
                ) : null}
                <Field label={t('common.note')}>
                  {(id) => (
                    <Textarea
                      id={id}
                      rows={2}
                      value={draft.note}
                      onChange={(e) => patch({ note: e.target.value })}
                    />
                  )}
                </Field>
              </div>
            </div>
            {draft.items.length && split.errors.length ? (
              <ul className="mt-3 list-disc pl-5 text-sm text-danger">
                {split.errors.map((e) => (
                  <li key={e}>{errorText[e]}</li>
                ))}
              </ul>
            ) : null}
            {submit.error ? (
              <div className="mt-3">
                <ErrorBox error={submit.error} onRetry={send} />
              </div>
            ) : null}
            <div className="mt-4">
              <Button onClick={send} disabled={blocked || submit.isPending}>
                {submit.isPending ? t('common.submitting') : t('sales.submit')}
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  currency,
  strong,
  danger,
}: {
  label: string;
  value: string | undefined;
  currency: SaleDraft['currency'];
  strong?: boolean;
  danger?: boolean;
}) {
  return (
    <div
      className={`flex justify-between ${strong ? 'text-base font-semibold' : ''} ${danger ? 'text-danger' : ''}`}
    >
      <span>{label}</span>
      <MoneyText value={value ?? null} currency={currency} />
    </div>
  );
}

function CategoryProducts({
  categoryId,
  onPick,
}: {
  categoryId: string;
  onPick: (p: Product) => void;
}) {
  const list = useCursorList(['products', '', categoryId, 'pos'], (cursor) =>
    catalogApi.products({ categoryId, cursor, limit: 50 }),
  );
  return (
    <DataTable<Product>
      rows={list.items.filter((p) => p.isActive)}
      rowKey={(p) => p.id}
      isLoading={list.isLoading}
      error={list.error}
      hasMore={list.hasNextPage}
      loadingMore={list.isFetchingNextPage}
      onLoadMore={() => void list.fetchNextPage()}
      onRowClick={onPick}
      columns={[
        { key: 'name', title: '', render: (p) => productLabel(p) },
        {
          key: 'stock',
          title: '',
          className: 'text-right tabular-nums',
          render: (p) => p.stockUnits,
        },
      ]}
    />
  );
}
