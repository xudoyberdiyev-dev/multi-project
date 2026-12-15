'use client';

import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { catalogApi, customersApi, stockApi, suppliersApi } from '@/lib/api/endpoints';
import {
  CURRENCIES,
  PAYMENT_METHODS,
  type Currency,
  type Customer,
  type LocationType,
  type PaymentMethod,
  type Product,
  type Supplier,
} from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { isValidMoneyInput, isZero } from '@multishop/shared/money';
import { productLabel, useCategories, useLocations } from '@/lib/queries';
import { MoneyText, useDebounced } from './common';
import { Button, Input, Select, cx } from './ui';

export function LocationSelect({
  id,
  value,
  onChange,
  allowAll,
  type,
  activeOnly = true,
}: {
  id?: string;
  value: string;
  onChange: (id: string) => void;
  allowAll?: boolean;
  type?: LocationType;
  activeOnly?: boolean;
}) {
  const { t } = useI18n();
  const { data = [] } = useLocations();
  const list = data.filter((l) => (!activeOnly || l.isActive) && (!type || l.type === type));
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{allowAll ? t('stock.allLocations') : t('common.select')}</option>
      {list.map((l) => (
        <option key={l.id} value={l.id}>
          {l.name} ({t(`enums.locationType.${l.type}`)})
        </option>
      ))}
    </Select>
  );
}

export function CurrencySelect({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: Currency;
  onChange: (c: Currency) => void;
}) {
  const { t } = useI18n();
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value as Currency)}>
      {CURRENCIES.map((c) => (
        <option key={c} value={c}>
          {t(`enums.currencyName.${c}`)}
        </option>
      ))}
    </Select>
  );
}

export function CategorySelect({
  id,
  value,
  onChange,
  allowAll,
}: {
  id?: string;
  value: string;
  onChange: (id: string) => void;
  allowAll?: boolean;
}) {
  const { t } = useI18n();
  const { data = [] } = useCategories();
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{allowAll ? t('catalog.allCategories') : t('common.select')}</option>
      {data
        .filter((c) => c.isActive || c.id === value)
        .map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
    </Select>
  );
}

/** Qidiruv natijalari ro'yxati bilan matn maydoni. */
function SearchBox<T>({
  placeholder,
  query,
  setQuery,
  results,
  isFetching,
  render,
  rowKey,
  onPick,
  onEnter,
}: {
  placeholder: string;
  query: string;
  setQuery: (q: string) => void;
  results: T[];
  isFetching: boolean;
  render: (row: T) => ReactNode;
  rowKey: (row: T) => string;
  onPick: (row: T) => void;
  /** Enter bosilganda (USB skaner kod oxirida Enter yuboradi); true — so'rov tozalanadi. */
  onEnter?: (query: string) => Promise<boolean> | boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <Input
        value={query}
        placeholder={placeholder}
        onKeyDown={
          onEnter
            ? (e) => {
                if (e.key !== 'Enter' || !query.trim()) return;
                e.preventDefault();
                const q = query;
                void Promise.resolve(onEnter(q.trim())).then((handled) => {
                  if (handled) {
                    setQuery('');
                    setOpen(false);
                  }
                });
              }
            : undefined
        }
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        role="combobox"
        aria-expanded={open}
      />
      {open && query.trim() ? (
        <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg">
          {isFetching && !results.length ? (
            <li className="px-3 py-2 text-sm text-slate-500">{t('common.loading')}</li>
          ) : null}
          {!isFetching && !results.length ? (
            <li className="px-3 py-2 text-sm text-slate-500">{t('common.empty')}</li>
          ) : null}
          {results.map((r) => (
            <li key={rowKey(r)}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-sm hover:bg-indigo-50"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick(r);
                  setOpen(false);
                }}
              >
                {render(r)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * Tovar qidiruvi (nom, artikul, brend; shtrix-kod — aniq moslik — GET /products?q). `locationId`
 * berilsa — shu joydagi qoldiq. `onScan` — Enter bosilganda (skaner), true qaytarsa so'rov tozalanadi.
 */
export function ProductSearch({
  onSelect,
  locationId,
  categoryId,
  keepQuery,
  onScan,
}: {
  onSelect: (p: Product) => void;
  locationId?: string;
  categoryId?: string;
  keepQuery?: boolean;
  onScan?: (code: string) => Promise<boolean>;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim(), 250);
  const products = useQuery({
    queryKey: ['product-search', q, categoryId ?? ''],
    queryFn: () => catalogApi.products({ q, categoryId: categoryId || undefined, limit: 20 }),
    enabled: q.length > 0,
  });
  const stock = useQuery({
    queryKey: ['stock-search', q, locationId ?? ''],
    queryFn: () => stockApi.list({ q, locationId, limit: 50 }),
    enabled: q.length > 0 && !!locationId,
  });
  const stockBy = new Map((stock.data?.items ?? []).map((s) => [s.productId, s.totalUnits]));
  return (
    <SearchBox
      placeholder={t('warehouse.productSearch')}
      query={query}
      setQuery={setQuery}
      results={products.data?.items ?? []}
      isFetching={products.isFetching}
      rowKey={(p) => p.id}
      onEnter={onScan}
      onPick={(p) => {
        onSelect(p);
        if (!keepQuery) setQuery('');
      }}
      render={(p) => (
        <span className="flex justify-between gap-2">
          <span>
            {productLabel(p)}
            {!p.isActive ? (
              <span className="ml-2 text-xs text-red-600">{t('catalog.notForSale')}</span>
            ) : null}
          </span>
          {locationId ? (
            <span className="text-xs text-slate-500">
              {t('sales.inStock', { count: stockBy.get(p.id) ?? 0 })}
            </span>
          ) : null}
        </span>
      )}
    />
  );
}

export function CustomerPicker({
  value,
  onChange,
}: {
  value: Customer | null;
  onChange: (c: Customer | null) => void;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim(), 250);
  const res = useQuery({
    queryKey: ['customer-search', q],
    queryFn: () => customersApi.list({ q, limit: 20 }),
    enabled: q.length > 0,
  });
  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
        <span>
          {value.name}
          {value.phone ? <span className="ml-2 text-slate-500">{value.phone}</span> : null}
        </span>
        <Button size="sm" variant="ghost" onClick={() => onChange(null)}>
          {t('common.change')}
        </Button>
      </div>
    );
  }
  return (
    <SearchBox
      placeholder={t('sales.chooseCustomer')}
      query={query}
      setQuery={setQuery}
      results={res.data?.items ?? []}
      isFetching={res.isFetching}
      rowKey={(c) => c.id}
      onPick={(c) => {
        onChange(c);
        setQuery('');
      }}
      render={(c) => (
        <span className="flex justify-between gap-2">
          <span>
            {c.name} <span className="text-slate-500">{c.phone ?? ''}</span>
          </span>
          <span className="text-xs text-slate-500">
            {c.balances
              .filter((b) => !isZero(b.debt))
              .map((b) => (
                <MoneyText
                  key={b.currency}
                  value={b.debt}
                  currency={b.currency}
                  className="ml-2 text-red-600"
                />
              ))}
          </span>
        </span>
      )}
    />
  );
}

export function SupplierPicker({
  value,
  onChange,
}: {
  value: Supplier | null;
  onChange: (s: Supplier | null) => void;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim(), 250);
  const res = useQuery({
    queryKey: ['supplier-search', q],
    queryFn: () => suppliersApi.list({ q, limit: 20 }),
    enabled: q.length > 0,
  });
  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
        <span>{value.name}</span>
        <Button size="sm" variant="ghost" onClick={() => onChange(null)}>
          {t('common.change')}
        </Button>
      </div>
    );
  }
  return (
    <SearchBox
      placeholder={t('warehouse.supplier')}
      query={query}
      setQuery={setQuery}
      results={(res.data?.items ?? []).filter((s) => s.isActive)}
      isFetching={res.isFetching}
      rowKey={(s) => s.id}
      onPick={(s) => {
        onChange(s);
        setQuery('');
      }}
      render={(s) => (
        <span>
          {s.name} <span className="text-slate-500">{s.phone ?? ''}</span>
        </span>
      )}
    />
  );
}

export interface PaymentRow {
  method: PaymentMethod;
  currency: Currency;
  amount: string;
}

/** To'lov qatorlari: usul, (ixtiyoriy) valyuta, summa. */
export function PaymentsEditor({
  rows,
  onChange,
  fixedCurrency,
  extra,
}: {
  rows: PaymentRow[];
  onChange: (rows: PaymentRow[]) => void;
  /** Berilsa — valyuta tanlanmaydi (hujjat valyutasi). */
  fixedCurrency?: Currency;
  extra?: (index: number) => ReactNode;
}) {
  const { t } = useI18n();
  const update = (i: number, patch: Partial<PaymentRow>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="flex flex-col gap-2">
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <Select
            aria-label={t('common.method')}
            className="w-40"
            value={r.method}
            onChange={(e) => update(i, { method: e.target.value as PaymentMethod })}
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {t(`enums.paymentMethod.${m}`)}
              </option>
            ))}
          </Select>
          {fixedCurrency ? null : (
            <Select
              aria-label={t('common.currency')}
              className="w-32"
              value={r.currency}
              onChange={(e) => update(i, { currency: e.target.value as Currency })}
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          )}
          <Input
            aria-label={t('common.amount')}
            className={cx('w-40', r.amount && !isValidMoneyInput(r.amount) ? 'border-red-400' : '')}
            inputMode="decimal"
            value={r.amount}
            placeholder="0"
            onChange={(e) => update(i, { amount: e.target.value })}
          />
          {extra?.(i)}
          {rows.length > 1 ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onChange(rows.filter((_, j) => j !== i))}
            >
              ✕
            </Button>
          ) : null}
        </div>
      ))}
      {rows.length < PAYMENT_METHODS.length * 2 ? (
        <div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              onChange([
                ...rows,
                {
                  method: PAYMENT_METHODS[rows.length % PAYMENT_METHODS.length]!,
                  currency: fixedCurrency ?? rows[0]?.currency ?? 'UZS',
                  amount: '',
                },
              ])
            }
          >
            + {t('common.addPayment')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
