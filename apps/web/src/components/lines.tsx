'use client';

import type { LineMode, PackConfig, Product, StockLineInput } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { productLabel, usePackConfigs } from '@/lib/queries';
import { ProductSearch } from './pickers';
import { Button, Input, Select, Table, Td, Th } from './ui';

export interface StockLineDraft {
  key: string;
  product: Product;
  mode: LineMode;
  quantity: string;
  size: string;
}

/** Tovar uchun mumkin bo'lgan o'lchamlar: qadoqli — konfiguratsiya, dona — narxlar jadvali. */
export function sizesFor(product: Product, packConfigs: PackConfig[] | undefined): string[] {
  if (product.unitKind === 'PIECE')
    return product.sizes.filter((s) => s.isActive).map((s) => s.size);
  const cfg = packConfigs?.find((c) => c.id === product.packConfigId);
  return cfg?.items.map((i) => i.size) ?? [];
}

export function defaultMode(product: Product): LineMode {
  return product.unitKind === 'PIECE' ? 'PIECE' : 'FULL_PACK';
}

export function toStockLines(lines: StockLineDraft[]): StockLineInput[] {
  return lines.map((l) => ({
    productId: l.product.id,
    mode: l.mode,
    quantity: Number.parseInt(l.quantity, 10),
    ...(l.mode === 'FULL_PACK' ? {} : { size: l.size }),
  }));
}

export function validStockLines(lines: StockLineDraft[]): boolean {
  return (
    lines.length > 0 &&
    lines.every(
      (l) =>
        /^[1-9]\d{0,6}$/.test(l.quantity) &&
        (l.mode === 'FULL_PACK' || l.mode === 'PIECE' || l.size.trim().length > 0),
    )
  );
}

let seq = 0;
export const lineKey = () => `l${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Ko'chirish, brak, qaytarish qatorlari: FULL_PACK (qadoq), UNIT (o'lcham juftlari), PIECE (dona). */
export function StockLinesEditor({
  lines,
  onChange,
  locationId,
}: {
  lines: StockLineDraft[];
  onChange: (lines: StockLineDraft[]) => void;
  locationId?: string;
}) {
  const { t } = useI18n();
  const { data: packConfigs } = usePackConfigs();
  const update = (key: string, patch: Partial<StockLineDraft>) =>
    onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  return (
    <div className="flex flex-col gap-3">
      <ProductSearch
        locationId={locationId}
        onSelect={(p) => {
          const sizes = sizesFor(p, packConfigs);
          onChange([
            ...lines,
            {
              key: lineKey(),
              product: p,
              mode: defaultMode(p),
              quantity: '1',
              size: sizes.length === 1 ? sizes[0]! : '',
            },
          ]);
        }}
      />
      {lines.length ? (
        <Table>
          <thead className="bg-slate-50">
            <tr>
              <Th>{t('common.product')}</Th>
              <Th>{t('warehouse.mode')}</Th>
              <Th>{t('common.size')}</Th>
              <Th>{t('common.quantity')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((l) => {
              const sizes = sizesFor(l.product, packConfigs);
              const modes: LineMode[] =
                l.product.unitKind === 'PIECE' ? ['PIECE'] : ['FULL_PACK', 'UNIT'];
              return (
                <tr key={l.key}>
                  <Td className="whitespace-normal">{productLabel(l.product)}</Td>
                  <Td>
                    <Select
                      aria-label={t('warehouse.mode')}
                      value={l.mode}
                      onChange={(e) => update(l.key, { mode: e.target.value as LineMode })}
                    >
                      {modes.map((m) => (
                        <option key={m} value={m}>
                          {t(`enums.lineMode.${m}`)}
                        </option>
                      ))}
                    </Select>
                  </Td>
                  <Td>
                    {l.mode === 'FULL_PACK' ? (
                      '—'
                    ) : sizes.length ? (
                      <Select
                        aria-label={t('common.size')}
                        value={l.size}
                        onChange={(e) => update(l.key, { size: e.target.value })}
                      >
                        <option value="">{t('common.select')}</option>
                        {sizes.map((s) => (
                          <option key={s} value={s}>
                            {s || '—'}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Input
                        aria-label={t('common.size')}
                        value={l.size}
                        onChange={(e) => update(l.key, { size: e.target.value })}
                      />
                    )}
                  </Td>
                  <Td>
                    <Input
                      aria-label={t('common.quantity')}
                      className="w-24"
                      inputMode="numeric"
                      value={l.quantity}
                      onChange={(e) => update(l.key, { quantity: e.target.value })}
                    />
                  </Td>
                  <Td>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onChange(lines.filter((x) => x.key !== l.key))}
                    >
                      ✕
                    </Button>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      ) : null}
    </div>
  );
}
