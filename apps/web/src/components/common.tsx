'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { problemMessage } from '@multishop/shared/problem';
import type { Currency } from '@multishop/shared/api-types';
import { useAuth } from '@/lib/auth/auth';
import { useI18n } from '@/lib/i18n';
import { formatMoney, formatNumber } from '@multishop/shared/money';
import { productLabel, useProductsMap } from '@/lib/queries';
import { Alert, Button, EmptyState } from './ui';

/** Server xatosini foydalanuvchi tilida ko'rsatadi (biznes kodlari, qoldiq qatorlari, maydonlar). */
export function ErrorBox({
  error,
  onRetry,
  productIds,
}: {
  error: unknown;
  onRetry?: () => void;
  productIds?: string[];
}) {
  const { t, has } = useI18n();
  const products = useProductsMap(
    productIds ??
      (error && typeof error === 'object' && 'errors' in error && Array.isArray(error.errors)
        ? (error.errors as Array<Record<string, unknown>>)
            .map((e) => (typeof e.productId === 'string' ? e.productId : null))
            .filter((x): x is string => !!x)
        : []),
  );
  if (!error) return null;
  const { message, details } = problemMessage(error, t, has, (id) =>
    products.has(id) ? productLabel(products.get(id)) : undefined,
  );
  const isNetwork =
    typeof error === 'object' && error !== null && 'code' in error && error.code === 'NETWORK';
  return (
    <Alert
      tone="red"
      title={message}
      actions={
        onRetry && isNetwork ? (
          <Button size="sm" variant="secondary" onClick={onRetry}>
            {t('common.retry')}
          </Button>
        ) : null
      }
    >
      {details.length ? (
        <ul className="list-disc pl-5">
          {details.map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
      ) : null}
    </Alert>
  );
}

export function MoneyText({
  value,
  currency,
  className,
}: {
  value: string | null | undefined;
  currency: Currency;
  className?: string;
}) {
  const { t } = useI18n();
  if (value === null || value === undefined) return <span className={className}>—</span>;
  const labels = { UZS: t('enums.currency.UZS'), USD: t('enums.currency.USD') };
  return (
    <span className={`tabular-nums ${className ?? ''}`}>
      {formatMoney(value, currency, labels)}
    </span>
  );
}

export function Num({
  value,
  scale = 0,
}: {
  value: string | number | null | undefined;
  scale?: number;
}) {
  return (
    <span className="tabular-nums">
      {value === null || value === undefined ? '—' : formatNumber(value, scale)}
    </span>
  );
}

export function NoPermission() {
  const { t } = useI18n();
  return (
    <EmptyState
      text={
        <>
          <span className="block text-base font-medium text-slate-700">
            {t('common.noPermission')}
          </span>
          <span className="block">{t('common.noPermissionHint')}</span>
        </>
      }
      action={
        <Link className="text-indigo-600 hover:underline" href="/">
          {t('common.toHome')}
        </Link>
      }
    />
  );
}

/** Sahifa ichidagi bo'lim/tugma faqat ruxsat bo'lsa ko'rinadi. */
export function IfCan({ permission, children }: { permission: string; children: ReactNode }) {
  const { can } = useAuth();
  return can(permission) ? <>{children}</> : null;
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

export function DocLink({ id, number }: { id: string | null | undefined; number?: string }) {
  if (!id) return <span>—</span>;
  return (
    <Link className="text-indigo-600 hover:underline" href={`/documents/${id}`}>
      {number ?? id.slice(0, 8)}
    </Link>
  );
}

export function SuccessBox({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <Alert tone="green" actions={actions}>
      {children}
    </Alert>
  );
}
