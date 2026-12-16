import type { LineMode, Product, StockLineInput, TransferInput } from '@multishop/shared/api-types';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useI18n } from '../../i18n';
import type { StockStackParams } from '../../navigation/types';
import { productLabel, useLocations, useProduct } from '../../queries';
import { activeSizes, modesFor } from '../../sale/cart-ops';
import { useEndpoints } from '../../services';
import {
  Banner,
  Button,
  Card,
  Chips,
  ErrorView,
  Field,
  Screen,
  Section,
  Stepper,
  Txt,
} from '../../ui/components';
import { useDebounced, useSubmit } from '../../ui/hooks';

type Props = NativeStackScreenProps<StockStackParams, 'Transfer'>;

interface Line {
  product: Product;
  mode: LineMode;
  size: string;
  quantity: number;
}

/** Ko'chirish rejimi: qadoqli — butun qadoq yoki juft (yarim qadoq ko'chirilmaydi), donali — dona. */
const transferModes = (p: Product): LineMode[] =>
  modesFor(p.unitKind).filter((m) => m !== 'HALF_PACK');

export function toTransferLine(l: Line): StockLineInput {
  return l.mode === 'FULL_PACK'
    ? { productId: l.product.id, mode: l.mode, quantity: l.quantity }
    : { productId: l.product.id, mode: l.mode, quantity: l.quantity, size: l.size };
}

/** S-33 Ko'chirish (oddiy): bir joydan boshqasiga, qatorlar, `POST /transfers` + Idempotency-Key. */
export function TransferScreen({ route, navigation }: Props) {
  const { t } = useI18n();
  const api = useEndpoints();
  const queryClient = useQueryClient();
  const locations = useLocations();
  const initialProduct = useProduct(route.params?.productId);
  const [from, setFrom] = useState(route.params?.fromLocationId ?? '');
  const [to, setTo] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [query, setQuery] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const q = useDebounced(query.trim());
  const products = useQuery({
    queryKey: ['products', 'search', q],
    queryFn: () => api.catalog.products({ q, limit: 10 }),
    enabled: q.length > 0,
  });

  // Tovar sahifasidan ochilganda shu tovar bitta qator sifatida qo'shiladi (faqat bir marta).
  const [seeded, setSeeded] = useState(false);
  const initial = initialProduct.data;
  if (initial && !seeded) {
    setSeeded(true);
    if (lines.length === 0) {
      setLines([
        {
          product: initial,
          mode: transferModes(initial)[0]!,
          size: activeSizes(initial)[0] ?? '',
          quantity: 1,
        },
      ]);
    }
  }

  const send = useSubmit((body: TransferInput, key: string) => api.stock.transfer(body, key));
  const body: TransferInput = {
    locationId: from,
    toLocationId: to,
    lines: lines.map(toTransferLine),
  };
  const valid =
    !!from &&
    !!to &&
    from !== to &&
    lines.length > 0 &&
    lines.every(
      (l) => l.quantity > 0 && (l.mode === 'FULL_PACK' || l.size !== '' || l.mode === 'PIECE'),
    );

  const submit = async () => {
    const doc = await send.submit(body);
    if (!doc) return;
    setDone(doc.number);
    setLines([]);
    await queryClient.invalidateQueries({ queryKey: ['stock'] });
  };

  const locationOptions = (locations.data ?? [])
    .filter((l) => l.isActive)
    .map((l) => ({ value: l.id, label: l.name }));
  const update = (i: number, patch: Partial<Line>) =>
    setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <Screen>
      <Txt variant="muted">{t('stock.transferHint')}</Txt>
      {done ? <Banner tone="success" text={t('stock.transferDone', { number: done })} /> : null}
      <Section title={t('stock.from')}>
        <Chips<string> value={from || null} onChange={setFrom} options={locationOptions} />
      </Section>
      <Section title={t('stock.to')}>
        <Chips<string> value={to || null} onChange={setTo} options={locationOptions} />
      </Section>
      {from && to && from === to ? <Banner tone="danger" text={t('stock.sameLocation')} /> : null}

      <Section title={t('common.product')}>
        <Field
          value={query}
          onChangeText={setQuery}
          placeholder={t('sales.searchProduct')}
          autoCapitalize="none"
        />
        {q
          ? products.data?.items.map((p) => (
              <Button
                key={p.id}
                title={productLabel(p)}
                variant="secondary"
                onPress={() => {
                  setLines([
                    ...lines,
                    {
                      product: p,
                      mode: transferModes(p)[0]!,
                      size: activeSizes(p)[0] ?? '',
                      quantity: 1,
                    },
                  ]);
                  setQuery('');
                }}
              />
            ))
          : null}
        {lines.map((l, i) => (
          <Card key={`${l.product.id}-${i}`}>
            <Txt variant="h2">{productLabel(l.product)}</Txt>
            <Chips<LineMode>
              value={l.mode}
              onChange={(mode) => update(i, { mode })}
              options={transferModes(l.product).map((m) => ({
                value: m,
                label: t(`enums.lineMode.${m}`),
              }))}
            />
            {l.mode !== 'FULL_PACK' && activeSizes(l.product).length ? (
              <Chips<string>
                value={l.size || null}
                onChange={(size) => update(i, { size })}
                options={activeSizes(l.product).map((s) => ({ value: s, label: s }))}
              />
            ) : null}
            <Stepper
              label={t('common.quantity')}
              value={l.quantity}
              min={1}
              onChange={(quantity) => update(i, { quantity })}
            />
            <Button
              title={t('common.remove')}
              variant="ghost"
              onPress={() => setLines(lines.filter((_, j) => j !== i))}
            />
          </Card>
        ))}
      </Section>

      {send.error ? <ErrorView error={send.error} /> : null}
      <Button
        title={send.error ? t('common.resend') : t('stock.submitTransfer')}
        onPress={() => void submit()}
        disabled={!valid}
        loading={send.isPending}
      />
      {done ? (
        <Button title={t('common.done')} variant="ghost" onPress={() => navigation.goBack()} />
      ) : null}
    </Screen>
  );
}
