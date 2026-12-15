'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorBox } from '@/components/common';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Spinner,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { catalogApi } from '@/lib/api/endpoints';
import type { PackConfig, SizeQuantity } from '@multishop/shared/api-types';
import { useAuth } from '@/lib/auth/auth';
import { useI18n } from '@/lib/i18n';
import { qk, usePackConfigs } from '@/lib/queries';

interface ItemDraft {
  size: string;
  quantity: string;
}

/** Qadoq tarkibi qatorlari to'g'rimi: o'lcham bo'sh emas, takrorlanmaydi, soni musbat butun. */
function validPackItems(items: ItemDraft[]): boolean {
  if (!items.length) return false;
  const sizes = items.map((i) => i.size.trim());
  return (
    sizes.every((s) => s.length > 0) &&
    new Set(sizes).size === sizes.length &&
    items.every((i) => /^[1-9]\d{0,3}$/.test(i.quantity.trim()))
  );
}

/** S-64 Qadoq konfiguratsiyalari (o'lcham → juft soni). Ishlatilayotganini tahrirlab bo'lmaydi. */
export default function PackConfigsPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const manage = can('catalog.manage');
  const configs = usePackConfigs();
  const [editing, setEditing] = useState<PackConfig | 'new' | null>(null);
  return (
    <div className="max-w-3xl">
      <PageHeader
        title={t('catalog.packConfigsTitle')}
        actions={
          manage ? (
            <Button onClick={() => setEditing('new')}>+ {t('catalog.newPackConfig')}</Button>
          ) : null
        }
      />
      <Card>
        {configs.isLoading ? <Spinner label={t('common.loading')} /> : null}
        {configs.error ? <ErrorBox error={configs.error} /> : null}
        {configs.data && !configs.data.length ? <EmptyState text={t('common.empty')} /> : null}
        {configs.data?.length ? (
          <Table>
            <thead className="bg-slate-50">
              <tr>
                <Th>{t('common.name')}</Th>
                <Th>{t('catalog.items')}</Th>
                <Th className="text-right">{t('catalog.totalUnits')}</Th>
                <Th />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {configs.data.map((c) => (
                <tr key={c.id}>
                  <Td>{c.name}</Td>
                  <Td>{c.items.map((i) => `${i.size}×${i.quantity}`).join(', ')}</Td>
                  <Td className="text-right tabular-nums">{c.totalUnits}</Td>
                  <Td className="text-right">
                    {c.inUse ? (
                      <Badge tone="gray">{t('catalog.inUse')}</Badge>
                    ) : manage ? (
                      <Button size="sm" variant="ghost" onClick={() => setEditing(c)}>
                        {t('common.edit')}
                      </Button>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : null}
        <p className="mt-3 text-xs text-slate-500">{t('catalog.inUseHint')}</p>
      </Card>
      {editing ? (
        <PackConfigModal
          config={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

function PackConfigModal({ config, onClose }: { config: PackConfig | null; onClose: () => void }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [name, setName] = useState(config?.name ?? '');
  const [items, setItems] = useState<ItemDraft[]>(
    config?.items.map((i) => ({ size: i.size, quantity: String(i.quantity) })) ?? [
      { size: '', quantity: '' },
    ],
  );
  const total = items.reduce((s, i) => s + (Number.parseInt(i.quantity, 10) || 0), 0);
  const valid = name.trim().length > 0 && validPackItems(items);
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: name.trim(),
        items: items.map(
          (i): SizeQuantity => ({
            size: i.size.trim(),
            quantity: Number.parseInt(i.quantity, 10),
          }),
        ),
      };
      return config
        ? catalogApi.updatePackConfig(config.id, body)
        : catalogApi.createPackConfig(body);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.packConfigs });
      onClose();
    },
  });
  const update = (i: number, patch: Partial<ItemDraft>) =>
    setItems(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  return (
    <Modal
      open
      title={config ? config.name : t('catalog.newPackConfig')}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => save.mutate()} disabled={!valid || save.isPending}>
            {save.isPending ? t('common.saving') : t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('common.name')}>
          {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <div className="flex flex-col gap-2">
          {items.map((it, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                className="w-28"
                aria-label={t('common.size')}
                placeholder={t('common.size')}
                value={it.size}
                onChange={(e) => update(i, { size: e.target.value })}
              />
              <span>×</span>
              <Input
                className="w-24"
                aria-label={t('common.quantity')}
                placeholder={t('common.quantity')}
                inputMode="numeric"
                value={it.quantity}
                onChange={(e) => update(i, { quantity: e.target.value.replace(/\D/g, '') })}
              />
              {items.length > 1 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setItems(items.filter((_, j) => j !== i))}
                >
                  ✕
                </Button>
              ) : null}
            </div>
          ))}
          <div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setItems([...items, { size: '', quantity: '' }])}
            >
              + {t('catalog.addSize')}
            </Button>
          </div>
          <p className="text-sm text-slate-600">
            {t('catalog.totalUnits')}: <b>{total}</b>
          </p>
        </div>
        {save.error ? <ErrorBox error={save.error} /> : null}
      </div>
    </Modal>
  );
}
