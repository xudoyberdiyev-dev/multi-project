'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorBox } from '@/components/common';
import { Badge, Button, Card, EmptyState, Input, PageHeader, Spinner, cx } from '@/components/ui';
import { catalogApi } from '@/lib/api/endpoints';
import type { Attribute, Category } from '@multishop/shared/api-types';
import { useAuth } from '@/lib/auth/auth';
import { useI18n } from '@/lib/i18n';
import { qk, useAttributes, useCategories } from '@/lib/queries';

/** S-62 Kategoriyalar va har bir kategoriyaning qo'shimcha belgilari. */
export default function CategoriesPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const manage = can('catalog.manage');
  const queryClient = useQueryClient();
  const categories = useCategories();
  const [selected, setSelected] = useState<string>('');
  const [newName, setNewName] = useState('');
  const current = categories.data?.find((c) => c.id === selected);

  const create = useMutation({
    mutationFn: (name: string) => catalogApi.createCategory({ name }),
    onSuccess: (c) => {
      setNewName('');
      setSelected(c.id);
      void queryClient.invalidateQueries({ queryKey: qk.categories });
    },
  });

  return (
    <div>
      <PageHeader title={t('catalog.categoriesTitle')} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t('catalog.categoriesTitle')}>
          {manage ? (
            <form
              className="mb-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (newName.trim()) create.mutate(newName.trim());
              }}
            >
              <Input
                aria-label={t('catalog.newCategory')}
                placeholder={t('catalog.newCategory')}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <Button type="submit" disabled={!newName.trim() || create.isPending}>
                {t('common.add')}
              </Button>
            </form>
          ) : null}
          {create.error ? <ErrorBox error={create.error} /> : null}
          {categories.isLoading ? <Spinner label={t('common.loading')} /> : null}
          {categories.error ? <ErrorBox error={categories.error} /> : null}
          <ul className="divide-y divide-slate-100">
            {(categories.data ?? []).map((c) => (
              <CategoryRow
                key={c.id}
                category={c}
                selected={c.id === selected}
                manage={manage}
                onSelect={() => setSelected(c.id)}
              />
            ))}
          </ul>
        </Card>
        <Card
          title={
            current ? t('catalog.attributesOf', { name: current.name }) : t('catalog.attributes')
          }
        >
          {current ? (
            <Attributes category={current} manage={manage} />
          ) : (
            <EmptyState text={t('catalog.selectCategory')} />
          )}
        </Card>
      </div>
    </div>
  );
}

function CategoryRow({
  category,
  selected,
  manage,
  onSelect,
}: {
  category: Category;
  selected: boolean;
  manage: boolean;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const update = useMutation({
    mutationFn: (body: { name?: string; isActive?: boolean }) =>
      catalogApi.updateCategory(category.id, body),
    onSuccess: () => {
      setEditing(false);
      void queryClient.invalidateQueries({ queryKey: qk.categories });
    },
  });
  return (
    <li className={cx('flex flex-wrap items-center gap-2 py-2', selected ? 'bg-indigo-50' : '')}>
      {editing ? (
        <>
          <Input
            className="flex-1"
            aria-label={t('common.name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button
            size="sm"
            onClick={() => update.mutate({ name: name.trim() })}
            disabled={!name.trim() || update.isPending}
          >
            {t('common.save')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
            {t('common.cancel')}
          </Button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="flex-1 px-2 text-left text-sm hover:underline"
            onClick={onSelect}
          >
            {category.name}
          </button>
          {!category.isActive ? <Badge tone="gray">{t('common.inactive')}</Badge> : null}
          {manage ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
                {t('common.edit')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => update.mutate({ isActive: !category.isActive })}
                disabled={update.isPending}
              >
                {category.isActive ? t('common.inactive') : t('common.active')}
              </Button>
            </>
          ) : null}
        </>
      )}
      {update.error ? (
        <div className="w-full">
          <ErrorBox error={update.error} />
        </div>
      ) : null}
    </li>
  );
}

function Attributes({ category, manage }: { category: Category; manage: boolean }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const attrs = useAttributes(category.id);
  const [name, setName] = useState('');
  const invalidate = () =>
    void queryClient.invalidateQueries({ queryKey: qk.attributes(category.id) });
  const create = useMutation({
    mutationFn: () =>
      catalogApi.createAttribute(category.id, {
        name: name.trim(),
        sortOrder: (attrs.data?.length ?? 0) + 1,
      }),
    onSuccess: () => {
      setName('');
      invalidate();
    },
  });
  return (
    <div className="flex flex-col gap-3">
      {manage ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) create.mutate();
          }}
        >
          <Input
            aria-label={t('catalog.newAttribute')}
            placeholder={t('catalog.newAttribute')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button type="submit" disabled={!name.trim() || create.isPending}>
            {t('common.add')}
          </Button>
        </form>
      ) : null}
      {create.error ? <ErrorBox error={create.error} /> : null}
      {attrs.isLoading ? <Spinner label={t('common.loading')} /> : null}
      {attrs.error ? <ErrorBox error={attrs.error} /> : null}
      {attrs.data && !attrs.data.length ? <EmptyState text={t('common.empty')} /> : null}
      <ul className="divide-y divide-slate-100">
        {(attrs.data ?? []).map((a) => (
          <AttributeRow key={a.id} attribute={a} manage={manage} onSaved={invalidate} />
        ))}
      </ul>
    </div>
  );
}

function AttributeRow({
  attribute,
  manage,
  onSaved,
}: {
  attribute: Attribute;
  manage: boolean;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(attribute.name);
  const [order, setOrder] = useState(String(attribute.sortOrder));
  const dirty = name.trim() !== attribute.name || order !== String(attribute.sortOrder);
  const update = useMutation({
    mutationFn: () =>
      catalogApi.updateAttribute(attribute.id, {
        name: name.trim(),
        sortOrder: Number.parseInt(order, 10) || 0,
      }),
    onSuccess: onSaved,
  });
  if (!manage) {
    return (
      <li className="flex justify-between py-2 text-sm">
        <span>{attribute.name}</span>
        <span className="text-slate-500">#{attribute.sortOrder}</span>
      </li>
    );
  }
  return (
    <li className="flex flex-wrap items-center gap-2 py-2">
      <Input
        className="flex-1"
        aria-label={t('common.name')}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Input
        className="w-20"
        aria-label={t('catalog.sortOrder')}
        inputMode="numeric"
        value={order}
        onChange={(e) => setOrder(e.target.value.replace(/\D/g, ''))}
      />
      <Button
        size="sm"
        variant="secondary"
        disabled={!dirty || !name.trim() || update.isPending}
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
