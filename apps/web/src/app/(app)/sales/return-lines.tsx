'use client';

import { Checkbox, Input, Table, Td, Th } from '@/components/ui';
import type { Currency, LineMode, Money, ReturnLineInput } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { productLabel, useProductsMap } from '@/lib/queries';
import { MoneyText } from '@/components/common';

export type ReturnQty = Record<string, string>;
/** Brak deb belgilangan qatorlar (asl qator id → true). */
export type DefectiveMap = Record<string, boolean>;

/** Asl savdo qatori (GET /sales/{id} `lines`). */
export interface ReturnSourceLine {
  id: string;
  productId: string;
  mode: LineMode;
  size: string;
  quantity: number;
  unitPrice: Money;
}
export interface ReturnSource {
  currency: Currency;
  lines: ReturnSourceLine[];
}

/**
 * Qaytariladigan miqdorlar → API qatorlari (0 va bo'shlar tashlanadi). Butun qadoq qatori — qadoqlar
 * soni (`size` siz), boshqalari — asl qator o'lchamidagi juft/dona.
 */
export function toReturnLines(
  lines: ReturnSourceLine[],
  qty: ReturnQty,
  defective: DefectiveMap = {},
): ReturnLineInput[] {
  return lines
    .map((l) => ({ line: l, n: Number.parseInt(qty[l.id] ?? '', 10) || 0 }))
    .filter((x) => x.n > 0)
    .map((x) => ({
      sourceLineId: x.line.id,
      quantity: x.n,
      ...(x.line.mode === 'FULL_PACK' ? {} : { size: x.line.size }),
      ...(defective[x.line.id] ? { defective: true } : {}),
    }));
}

export const returnQtyValid = (lines: ReturnSourceLine[], qty: ReturnQty) =>
  lines.every((l) => {
    const v = qty[l.id] ?? '';
    if (!v) return true;
    const n = Number.parseInt(v, 10);
    return /^\d+$/.test(v) && n <= l.quantity;
  });

/** S-28/S-29: asl savdo qatorlari va qaytariladigan soni. */
export function ReturnLinesTable({
  sale,
  qty,
  onChange,
  defective,
  onDefectiveChange,
}: {
  sale: ReturnSource;
  qty: ReturnQty;
  onChange: (q: ReturnQty) => void;
  /** Berilsa — "Brak" ustuni (writeoff.create bilan). */
  defective?: DefectiveMap;
  onDefectiveChange?: (d: DefectiveMap) => void;
}) {
  const { t } = useI18n();
  const products = useProductsMap(sale.lines.map((l) => l.productId));
  return (
    <Table>
      <thead className="bg-slate-50">
        <tr>
          <Th>{t('common.product')}</Th>
          <Th>{t('warehouse.mode')}</Th>
          <Th>{t('common.size')}</Th>
          <Th className="text-right">{t('sales.sold')}</Th>
          <Th className="text-right">{t('documents.unitPrice')}</Th>
          <Th>{t('sales.returnQty')}</Th>
          {onDefectiveChange ? <Th>{t('sales.defective')}</Th> : null}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {sale.lines.map((l) => {
          const v = qty[l.id] ?? '';
          const bad = !!v && Number.parseInt(v, 10) > l.quantity;
          return (
            <tr key={l.id}>
              <Td className="whitespace-normal">
                {productLabel(products.get(l.productId)) || l.productId.slice(0, 8)}
              </Td>
              <Td>{t(`enums.lineMode.${l.mode}`)}</Td>
              <Td>{l.size || '—'}</Td>
              <Td className="text-right tabular-nums">{l.quantity}</Td>
              <Td className="text-right">
                <MoneyText value={l.unitPrice} currency={sale.currency} />
              </Td>
              <Td>
                <Input
                  aria-label={t('sales.returnQty')}
                  className={`w-20 ${bad ? 'border-red-400' : ''}`}
                  inputMode="numeric"
                  placeholder="0"
                  value={v}
                  onChange={(e) => onChange({ ...qty, [l.id]: e.target.value.replace(/\D/g, '') })}
                />
              </Td>
              {onDefectiveChange ? (
                <Td>
                  <Checkbox
                    label={t('sales.defective')}
                    checked={!!defective?.[l.id]}
                    onChange={(v) => onDefectiveChange({ ...defective, [l.id]: v })}
                  />
                </Td>
              ) : null}
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
