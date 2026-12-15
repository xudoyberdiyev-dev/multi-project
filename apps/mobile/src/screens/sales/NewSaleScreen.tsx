import type {
  Currency,
  Customer,
  PaymentMethod,
  Product,
  SaleInput,
  SaleKind,
} from '@multishop/shared/api-types';
import { PAYMENT_METHODS } from '@multishop/shared/api-types';
import { isPositive } from '@multishop/shared/money';
import {
  buildSaleRequest,
  emptyDraft,
  fillRemaining,
  packOpeningState,
  validatePaymentSplit,
  type SaleDraft,
} from '@multishop/shared/sale/cart';
import { resolveBarcodeScan } from '@multishop/shared/sale/scan';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession } from '../../auth/session';
import { useI18n } from '../../i18n';
import type { SalesStackParams } from '../../navigation/types';
import { productLabel, useLocations, useProductsMap } from '../../queries';
import {
  addPayment,
  addToDraft,
  defaultLocation,
  nextKey,
  previewLine,
  removeItem,
  setItemDiscount,
  setItemQuantity,
} from '../../sale/cart-ops';
import { BarcodeScannerModal } from '../../scanner/BarcodeScanner';
import { lookupBarcode } from '../../scanner/scan-gate';
import { useEndpoints } from '../../services';
import { space } from '../../theme';
import {
  Banner,
  Button,
  Card,
  Chips,
  Empty,
  ErrorView,
  Field,
  KeyValue,
  Loading,
  Screen,
  Section,
  Stepper,
  SwitchRow,
  Txt,
  useMoney,
} from '../../ui/components';
import { useDebounced, useSubmit } from '../../ui/hooks';
import { AddItemPanel } from './AddItemPanel';
import { CustomerPicker } from './CustomerPicker';

type Props = NativeStackScreenProps<SalesStackParams, 'NewSale'>;

/**
 * S-21…S-25 Tezkor savdo: tur, joy, mijoz, valyuta → tovar qidiruvi (nom/artikul/brend; shtrix-kod —
 * kamera skaneri yoki qo'lda/skaner-klaviatura bilan yozilgan kod, aniq mos kelsa darhol savatga)
 * → savat → har o'zgarishda `POST /sales/preview` (300 ms kechikish) → to'lov → `POST /sales`
 * (Idempotency-Key). Narx, chegirma, avans, qarz — faqat serverdan.
 */
export function NewSaleScreen({ navigation }: Props) {
  const { t } = useI18n();
  const session = useSession();
  const api = useEndpoints();
  const queryClient = useQueryClient();
  const money = useMoney();
  const locations = useLocations();
  const canDiscount = session.can('discount.give');

  const [draft, setDraft] = useState<SaleDraft>(() => emptyDraft());
  const [customer, setCustomer] = useState<Pick<Customer, 'id' | 'name'> | null>(null);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Product | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanNote, setScanNote] = useState<{
    tone: 'success' | 'warning' | 'danger';
    text: string;
  } | null>(null);
  const [scanError, setScanError] = useState<unknown>(null);
  const q = useDebounced(query.trim());

  // Joy: tur bo'yicha standart (chakana — do'kon, ulgurji — ombor).
  if (!draft.locationId && locations.data?.length) {
    const locationId = defaultLocation(draft.saleKind, locations.data);
    if (locationId) setDraft((d) => ({ ...d, locationId }));
  }

  const update = useCallback((fn: (d: SaleDraft) => SaleDraft) => setDraft(fn), []);

  const products = useQuery({
    queryKey: ['products', 'search', q],
    queryFn: () => api.catalog.products({ q, limit: 20 }),
    enabled: q.length > 0,
  });
  const productNames = useProductsMap(draft.items.map((x) => x.product.id));
  const describeProduct = (id: string) => productLabel(productNames.get(id)) || undefined;

  const request: SaleInput = buildSaleRequest({ ...draft, customerId: customer?.id ?? null });
  const debouncedRequest = useDebounced(request, 300);
  const previewEnabled = draft.items.length > 0 && !!draft.locationId;
  const preview = useQuery({
    queryKey: ['sale-preview', debouncedRequest],
    queryFn: ({ signal }) => api.sales.preview(debouncedRequest, signal),
    enabled: previewEnabled && debouncedRequest.lines.length > 0,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 0,
  });
  const p = previewEnabled ? preview.data : undefined;
  const stalePreview =
    preview.isFetching || JSON.stringify(request) !== JSON.stringify(debouncedRequest);

  const split = validatePaymentSplit({
    total: p?.total ?? '0',
    advanceUsed: p?.advanceUsed ?? '0',
    payments: draft.payments,
    customerId: customer?.id ?? null,
    saleKind: draft.saleKind,
    hasItems: draft.items.length > 0,
  });
  const packs = packOpeningState(p?.packOpenings ?? []);

  const create = useSubmit((body: SaleInput, key: string) => api.sales.create(body, key));
  const canSubmit =
    !!p &&
    p.ok &&
    !stalePreview &&
    split.ok &&
    !packs.forbidden &&
    (!packs.needsConfirmation || draft.allowPackOpening) &&
    !create.isPending;

  const submit = async () => {
    const sale = await create.submit(request);
    if (!sale) return;
    await queryClient.invalidateQueries();
    setDraft(emptyDraft(draft.locationId, draft.saleKind));
    setCustomer(null);
    navigation.replace('SaleDetail', { id: sale.id });
  };

  const setKind = (saleKind: SaleKind) =>
    update((d) => ({
      ...d,
      saleKind,
      locationId: locations.data ? defaultLocation(saleKind, locations.data) : d.locationId,
      allowPackOpening: false,
    }));

  /**
   * Shtrix-kod: savatga darhol (1 qadoq / juft / dona) yoki usul tanlash paneli. `typed` — qidiruv
   * maydonidan: kod topilmasa oddiy matnli qidiruv davom etadi (artikul ham raqamli bo'lishi mumkin).
   * Qaytaradi: kod ishlandi (true) yoki matnli qidiruvga qoldirildi (false).
   */
  const handleCode = async (raw: string, typed: boolean): Promise<boolean> => {
    setScanNote(null);
    setScanError(null);
    try {
      const r = await resolveBarcodeScan(raw, (code) => lookupBarcode(api, code), nextKey());
      if (r.kind === 'notBarcode' || (typed && r.kind === 'notFound')) return false;
      if (r.kind === 'item') {
        update((d) => addToDraft(d, r.item));
        setScanNote({
          tone: 'success',
          text: t('sales.scanAdded', { product: productLabel(r.item.product) }),
        });
      } else if (r.kind === 'product') {
        setPicked(r.product);
        setScanNote({
          tone: 'warning',
          text: t('sales.scanChoose', { product: productLabel(r.product) }),
        });
      } else {
        setScanNote({ tone: 'danger', text: t('sales.scanNotFound', { code: r.code }) });
      }
      return true;
    } catch (e) {
      setScanError(e);
      return true;
    }
  };

  const onScanned = (code: string) => {
    setScanOpen(false);
    void handleCode(code, false);
  };

  const onSearchSubmit = async () => {
    const typed = query.trim();
    if (typed && (await handleCode(typed, true))) {
      setQuery('');
      return;
    }
    const items = products.data?.items ?? [];
    if (items.length === 1) {
      setPicked(items[0]!);
      setQuery('');
    }
  };

  return (
    <Screen>
      <Section title={t('sales.kind')}>
        <Chips<SaleKind>
          value={draft.saleKind}
          onChange={setKind}
          options={[
            { value: 'RETAIL', label: t('enums.saleKind.RETAIL') },
            { value: 'WHOLESALE', label: t('enums.saleKind.WHOLESALE') },
          ]}
        />
        {locations.isLoading ? <Loading /> : null}
        <Chips<string>
          testID="sale-location"
          value={draft.locationId || null}
          onChange={(locationId) => update((d) => ({ ...d, locationId, allowPackOpening: false }))}
          options={(locations.data ?? [])
            .filter((l) => l.isActive)
            .map((l) => ({ value: l.id, label: l.name }))}
        />
        <Chips<Currency>
          value={draft.currency}
          onChange={(currency) => update((d) => ({ ...d, currency }))}
          options={[
            { value: 'UZS', label: t('enums.currencyName.UZS') },
            { value: 'USD', label: t('enums.currencyName.USD') },
          ]}
        />
        <CustomerPicker selected={customer} onSelect={setCustomer} />
      </Section>

      <Section title={t('common.product')}>
        <Field
          value={query}
          onChangeText={setQuery}
          placeholder={t('sales.searchProduct')}
          autoCapitalize="none"
          onSubmitEditing={() => void onSearchSubmit()}
          testID="sale-product-search"
        />
        <Button
          title={t('sales.scan')}
          variant="secondary"
          onPress={() => setScanOpen(true)}
          testID="sale-scan"
        />
        <BarcodeScannerModal
          visible={scanOpen}
          onClose={() => setScanOpen(false)}
          onCode={onScanned}
        />
        {scanNote ? <Banner tone={scanNote.tone} text={scanNote.text} /> : null}
        {scanError ? <ErrorView error={scanError} /> : null}
        {q && products.isLoading ? <Loading /> : null}
        {q && products.data?.items.length === 0 ? <Empty text={t('sales.noProducts')} /> : null}
        {q
          ? products.data?.items.map((prod) => (
              <Card
                key={prod.id}
                onPress={() => {
                  setPicked(prod);
                  setQuery('');
                }}
              >
                <Txt variant="h2">{productLabel(prod)}</Txt>
                <Txt variant="small">{t(`enums.unitKind.${prod.unitKind}`)}</Txt>
              </Card>
            ))
          : null}
        {picked ? (
          <AddItemPanel
            product={picked}
            onClose={() => setPicked(null)}
            onAdd={(item) => {
              update((d) => addToDraft(d, item));
              setPicked(null);
            }}
          />
        ) : null}
      </Section>

      <Section title={t('sales.cart')}>
        {draft.items.length === 0 ? <Empty text={t('sales.cartEmpty')} /> : null}
        {draft.items.map((item, index) => {
          const line = previewLine(p, index);
          return (
            <Card key={item.key} testID={`cart-line-${index}`}>
              <Txt variant="h2">{productLabel(item.product)}</Txt>
              <Txt variant="small">
                {t(`enums.lineMode.${item.mode}`)}
                {item.mode === 'HALF_PACK'
                  ? ` · ${item.sizes.map((s) => `${s.size}×${s.quantity}`).join(', ')}`
                  : item.mode === 'UNIT' || (item.mode === 'PIECE' && item.size)
                    ? ` · ${item.size}`
                    : ''}
              </Txt>
              <View style={styles.row}>
                {item.mode !== 'HALF_PACK' ? (
                  <Stepper
                    label={productLabel(item.product)}
                    value={item.quantity}
                    onChange={(v) => update((d) => setItemQuantity(d, item.key, v))}
                  />
                ) : (
                  <View />
                )}
                <Txt variant="h2">{line ? money(line.amount, draft.currency) : '…'}</Txt>
              </View>
              {line && !line.inStock ? (
                <Txt variant="error">{t('errors.STOCK_INSUFFICIENT')}</Txt>
              ) : null}
              {canDiscount ? (
                <Field
                  label={t('sales.lineDiscount')}
                  value={item.discount}
                  onChangeText={(v) => update((d) => setItemDiscount(d, item.key, v))}
                  keyboardType="decimal-pad"
                />
              ) : null}
              <Button
                title={t('common.remove')}
                variant="ghost"
                onPress={() => update((d) => removeItem(d, item.key))}
              />
            </Card>
          );
        })}
        {canDiscount && draft.items.length ? (
          <Field
            label={t('sales.saleDiscount')}
            value={draft.discount}
            onChangeText={(discount) => update((d) => ({ ...d, discount }))}
            keyboardType="decimal-pad"
          />
        ) : null}
      </Section>

      {previewEnabled && preview.error && !stalePreview ? (
        <ErrorView error={preview.error} onRetry={() => void preview.refetch()} />
      ) : null}

      {p ? (
        <Card testID="sale-totals">
          {stalePreview ? <Txt variant="small">{t('sales.previewing')}</Txt> : null}
          <KeyValue label={t('sales.subtotal')} value={money(p.subtotal, p.currency)} />
          {isPositive(p.discountTotal) ? (
            <KeyValue
              label={t('sales.discountTotal')}
              value={`−${money(p.discountTotal, p.currency)}`}
            />
          ) : null}
          <KeyValue label={t('common.total')} value={money(p.total, p.currency)} />
          {isPositive(p.advanceUsed) ? (
            <KeyValue label={t('sales.advanceUsed')} value={money(p.advanceUsed, p.currency)} />
          ) : null}
          <KeyValue label={t('sales.amountDue')} value={money(p.amountDue, p.currency)} />
          <KeyValue
            label={t('sales.debt')}
            value={money(split.debt, p.currency)}
            tone={isPositive(split.debt) ? 'danger' : undefined}
          />
          {p.currency === 'USD' ? (
            <Txt variant="small">{t('sales.rate', { rate: p.rate })}</Txt>
          ) : null}
          {p.profit !== undefined && session.can('cost.view') ? (
            <KeyValue label={t('sales.profit')} value={money(p.profit, p.currency)} tone="muted" />
          ) : null}
        </Card>
      ) : null}

      {p?.shortages.map((s) => (
        <Banner
          key={`${s.lineIndex}-${s.size}`}
          tone="danger"
          text={t('sales.shortage', {
            product: describeProduct(s.productId) ?? s.productId.slice(0, 8),
            size: s.size || '—',
            requested: s.requested,
            available: s.available,
          })}
        />
      ))}
      {p && p.belowCostLines.length ? (
        <Banner text={t('sales.belowCost', { count: p.belowCostLines.length })} />
      ) : null}
      {p?.packOpenings.length ? (
        <Card>
          {p.packOpenings.map((o) => (
            <Txt key={`${o.lineIndex}-${o.size}`} variant="small">
              {t('sales.packOpenNeeded', {
                product: describeProduct(o.productId) ?? o.productId.slice(0, 8),
                packs: o.packs,
              })}
            </Txt>
          ))}
          {packs.forbidden ? (
            <Banner tone="danger" text={t('sales.packOpenForbidden')} />
          ) : packs.needsConfirmation ? (
            <SwitchRow
              label={t('sales.packOpenConfirm')}
              value={draft.allowPackOpening}
              onValueChange={(allowPackOpening) => update((d) => ({ ...d, allowPackOpening }))}
            />
          ) : null}
        </Card>
      ) : null}

      {draft.items.length ? (
        <Section title={t('sales.payments')}>
          {draft.payments.map((pay, i) => (
            <Card key={pay.method}>
              <Txt variant="h2">{t(`enums.paymentMethod.${pay.method}`)}</Txt>
              <Field
                value={pay.amount}
                onChangeText={(amount) =>
                  update((d) => ({
                    ...d,
                    payments: d.payments.map((x, j) => (j === i ? { ...x, amount } : x)),
                  }))
                }
                placeholder={t('sales.amount')}
                keyboardType="decimal-pad"
                testID={`payment-${pay.method}`}
              />
              {p ? (
                <Button
                  title={t('sales.fillRemaining')}
                  variant="ghost"
                  onPress={() =>
                    update((d) => ({
                      ...d,
                      payments: fillRemaining(d.payments, i, p.total, p.advanceUsed),
                    }))
                  }
                />
              ) : null}
            </Card>
          ))}
          <Chips<PaymentMethod>
            value={null}
            onChange={(m) => update((d) => ({ ...d, payments: addPayment(d.payments, m) }))}
            options={PAYMENT_METHODS.filter((m) => !draft.payments.some((x) => x.method === m)).map(
              (m) => ({ value: m, label: `+ ${t(`enums.paymentMethod.${m}`)}` }),
            )}
          />
          {isPositive(split.debt) ? (
            <Field
              label={t('sales.dueDate')}
              value={draft.dueDate ?? ''}
              onChangeText={(v) => update((d) => ({ ...d, dueDate: v || null }))}
              placeholder="2026-12-31"
            />
          ) : null}
          {p && !stalePreview
            ? split.errors
                .filter((e) => e !== 'EMPTY_CART')
                .map((e) => <Banner key={e} tone="danger" text={t(`saleErrors.${e}`)} />)
            : null}
        </Section>
      ) : null}

      {create.error ? <ErrorView error={create.error} describeProduct={describeProduct} /> : null}
      <Button
        title={create.error ? t('common.resend') : t('sales.confirm')}
        onPress={() => void submit()}
        disabled={!canSubmit}
        loading={create.isPending}
        testID="sale-submit"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: space.xs,
  },
});
