'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorBox } from '@/components/common';
import { Button, Card, EmptyState, Input, PageHeader, Spinner } from '@/components/ui';
import { catalogApi } from '@/lib/api/endpoints';
import type { Brand } from '@multishop/shared/api-types';
import { useAuth } from '@/lib/auth/auth';
import { useI18n } from '@/lib/i18n';
import { qk, useBrands } from '@/lib/queries';

/** S-63 Brendlar. */
export default function BrandsPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const manage = can('catalog.manage');
  const queryClient = useQueryClient();
  const brands = useBrands();
  const [name, setName] = useState('');
  const create = useMutation({
    mutationFn: () => catalogApi.createBrand(name.trim()),
    onSuccess: () => {
      setName('');
      void queryClient.invalidateQueries({ queryKey: qk.brands });
    },
  });
  return (
    <div className="max-w-2xl">
      <PageHeader title={t('catalog.brandsTitle')} />
      <Card>
        {manage ? (
          <form
            className="mb-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) create.mutate();
            }}
          >
            <Input
              aria-label={t('catalog.newBrand')}
              placeholder={t('catalog.newBrand')}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Button type="submit" disabled={!name.trim() || create.isPending}>
              {t('common.add')}
            </Button>
          </form>
        ) : null}
        {create.error ? <ErrorBox error={create.error} /> : null}
        {brands.isLoading ? <Spinner label={t('common.loading')} /> : null}
        {brands.error ? <ErrorBox error={brands.error} /> : null}
        {brands.data && !brands.data.length ? <EmptyState text={t('common.empty')} /> : null}
        <ul className="divide-y divide-slate-100">
          {(brands.data ?? []).map((b) => (
            <BrandRow key={b.id} brand={b} manage={manage} />
          ))}
        </ul>
      </Card>
    </div>
  );
}

function BrandRow({ brand, manage }: { brand: Brand; manage: boolean }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [name, setName] = useState(brand.name);
  const update = useMutation({
    mutationFn: () => catalogApi.updateBrand(brand.id, name.trim()),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: qk.brands }),
  });
  if (!manage) return <li className="py-2 text-sm">{brand.name}</li>;
  return (
    <li className="flex flex-wrap items-center gap-2 py-2">
      <Input
        className="flex-1"
        aria-label={t('common.name')}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Button
        size="sm"
        variant="secondary"
        disabled={!name.trim() || name.trim() === brand.name || update.isPending}
        onClick={() => update.mutate()}
      >
        {t('common.save')}
      </Button>
      {update.error ? (
        <div className="w-full">
          <ErrorBox error={update.error} />
        </div>
      ) : null}
    </li>
  );
}
