'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { sizesFor, lineKey } from '@/components/lines';
import { Button, Input, Select, cx } from '@/components/ui';
import { stockApi } from '@/lib/api/endpoints';
import type { LineMode, Product } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { productLabel, usePackConfigs } from '@/lib/queries';
import type { CartItem } from '@multishop/shared/sale/cart';

/**
 * S-22/S-23: tanlangan modelni savatga qo'shish — to'liq qadoq, yarim qadoq (o'lchamlar tanlovi),
 * juft (UNIT, ochiq qadoqdan) yoki dona.
 */
export function AddItemPanel({
  product,
  locationId,
  onAdd,
  onClose,
}: {
  product: Product;
  locationId: string;
  onAdd: (item: CartItem) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { data: packConfigs } = usePackConfigs();
  const packed = product.unitKind === 'PACKED';
  const modes: LineMode[] = packed ? ['FULL_PACK', 'HALF_PACK', 'UNIT'] : ['PIECE'];
  const [mode, setMode] = useState<LineMode>(modes[0]!);
  const [quantity, setQuantity] = useState('1');
  const sizes = sizesFor(product, packConfigs);
  const [size, setSize] = useState(sizes.length === 1 ? sizes[0]! : '');
  const [halfSizes, setHalfSizes] = useState<Record<string, string>>({});
  const stock = useQuery({
    queryKey: ['product-stock', product.id, locationId],
    queryFn: () => stockApi.product(product.id, locationId),
    enabled: !!locationId,
  });
  const openBySize = new Map<string, number>();
  for (const p of stock.data?.openPacks ?? []) {
    if (p.status !== 'OPEN') continue;
    for (const i of p.items) openBySize.set(i.size, (openBySize.get(i.size) ?? 0) + i.quantity);
  }
  const piecesBySize = new Map((stock.data?.pieces ?? []).map((p) => [p.size, p.quantity]));

  const qty = Number.parseInt(quantity, 10);
  const halfList = Object.entries(halfSizes)
    .map(([s, q]) => ({ size: s, quantity: Number.parseInt(q, 10) || 0 }))
    .filter((x) => x.quantity > 0);
  const valid =
    mode === 'HALF_PACK'
      ? halfList.length > 0
      : /^[1-9]\d{0,5}$/.test(quantity) &&
        (mode === 'FULL_PACK' || mode === 'PIECE' ? true : !!size) &&
        (mode !== 'PIECE' || sizes.length === 0 || sizes.includes(size));

  const add = () => {
    if (!valid) return;
    const base = { key: lineKey(), product, discount: '' };
    if (mode === 'HALF_PACK') onAdd({ ...base, mode, sizes: halfList });
    else if (mode === 'FULL_PACK') onAdd({ ...base, mode, quantity: qty });
    else onAdd({ ...base, mode: mode as 'UNIT' | 'PIECE', size, quantity: qty });
    onClose();
  };

  return (
    <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <p className="font-medium">{productLabel(product)}</p>
          {stock.data ? (
            <p className="text-xs text-slate-600">
              {t('stock.fullPacks')}: {stock.data.fullPacks}
              {packed
                ? ` · ${t('stock.openPackUnits')}: ${[...openBySize.values()].reduce((a, b) => a + b, 0)}`
                : ''}
            </p>
          ) : null}
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>
          ✕
        </Button>
      </div>
      <p className="mb-1 text-xs font-medium text-slate-600">{t('sales.howToSell')}</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {modes.map((m) => (
          <button
            key={m}
            type="button"
            className={cx(
              'rounded-md border px-3 py-1.5 text-sm',
              m === mode
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-300 bg-white',
            )}
            onClick={() => setMode(m)}
          >
            {t(`enums.lineMode.${m}`)}
          </button>
        ))}
      </div>
      {mode === 'HALF_PACK' ? (
        <div className="mb-3">
          <p className="mb-1 text-xs text-slate-600">{t('sales.pickSizes')}</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {sizes.map((s) => (
              <label key={s} className="flex flex-col text-xs">
                <span>
                  {s}{' '}
                  <span className="text-slate-500">
                    ({t('sales.openAvailable', { count: openBySize.get(s) ?? 0 })})
                  </span>
                </span>
                <Input
                  aria-label={`${t('common.size')} ${s}`}
                  inputMode="numeric"
                  value={halfSizes[s] ?? ''}
                  placeholder="0"
                  onChange={(e) =>
                    setHalfSizes({ ...halfSizes, [s]: e.target.value.replace(/\D/g, '') })
                  }
                />
              </label>
            ))}
          </div>
          {halfList.some((h) => h.quantity > (openBySize.get(h.size) ?? 0)) ? (
            <p className="mt-1 text-xs text-amber-700">{t('sales.packWillOpen')}</p>
          ) : null}
        </div>
      ) : (
        <div className="mb-3 flex flex-wrap items-end gap-2">
          {mode === 'UNIT' || (mode === 'PIECE' && sizes.length > 0) ? (
            <label className="flex flex-col text-xs">
              {t('common.size')}
              <Select
                aria-label={t('common.size')}
                value={size}
                onChange={(e) => setSize(e.target.value)}
              >
                <option value="">{t('common.select')}</option>
                {sizes.map((s) => (
                  <option key={s} value={s}>
                    {s || '—'} (
                    {mode === 'UNIT' ? (openBySize.get(s) ?? 0) : (piecesBySize.get(s) ?? 0)})
                  </option>
                ))}
              </Select>
            </label>
          ) : null}
          <label className="flex flex-col text-xs">
            {mode === 'FULL_PACK' ? t('sales.packsCount') : t('common.quantity')}
            <Input
              className="w-24"
              inputMode="numeric"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ''))}
            />
          </label>
          {mode === 'UNIT' && size && qty > (openBySize.get(size) ?? 0) ? (
            <p className="text-xs text-amber-700">{t('sales.packWillOpen')}</p>
          ) : null}
        </div>
      )}
      <Button onClick={add} disabled={!valid}>
        {t('sales.addToCart')}
      </Button>
    </div>
  );
}
