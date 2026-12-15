'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ErrorBox, MoneyText, SuccessBox } from '@/components/common';
import { CurrencySelect } from '@/components/pickers';
import { Button, Card, Checkbox, Field, Input, Select, Table, Td, Th } from '@/components/ui';
import { catalogApi } from '@/lib/api/endpoints';
import { fileUrl } from '@/lib/api/files';
import type { Currency, Product, ProductSize, UnitKind } from '@multishop/shared/api-types';
import { useAuth } from '@/lib/auth/auth';
import { useI18n } from '@/lib/i18n';
import { isValidMoneyInput, parseMoneyInput } from '@multishop/shared/money';
import { qk, useAttributes, useBrands, useCategories, usePackConfigs } from '@/lib/queries';

/** S-61 Model kartochkasi: asosiy ma'lumot (catalog.manage), narxlar (price.manage), rasm. */
export function ProductEditor({ product }: { product?: Product }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: categories = [] } = useCategories();
  const { data: brands = [] } = useBrands();
  const { data: packConfigs = [] } = usePackConfigs();
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const canManage = can('catalog.manage');

  const schema = z
    .object({
      categoryId: z.string().min(1, t('common.required')),
      brandId: z.string(),
      packConfigId: z.string(),
      article: z.string().trim().min(1, t('common.required')).max(64),
      name: z.string().trim().min(1, t('common.required')).max(200),
      color: z.string().trim().max(64),
      unitKind: z.enum(['PACKED', 'PIECE']),
      minStock: z.string().regex(/^\d{0,7}$/, t('common.positiveInt')),
      isActive: z.boolean(),
      attributes: z.record(z.string(), z.string()),
    })
    .refine((v) => v.unitKind === 'PIECE' || v.packConfigId, {
      path: ['packConfigId'],
      message: t('errors.PACK_CONFIG_REQUIRED'),
    });
  type FormValues = z.infer<typeof schema>;

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      categoryId: product?.categoryId ?? '',
      brandId: product?.brandId ?? '',
      packConfigId: product?.packConfigId ?? '',
      article: product?.article ?? '',
      name: product?.name ?? '',
      color: product?.color ?? '',
      unitKind: product?.unitKind ?? 'PACKED',
      minStock: product?.minStock?.toString() ?? '',
      isActive: product?.isActive ?? true,
      attributes: Object.fromEntries(
        (product?.attributes ?? []).map((a) => [a.attributeDefinitionId, a.value]),
      ),
    },
  });
  const categoryId = form.watch('categoryId');
  const unitKind = form.watch('unitKind');
  const { data: attributes = [] } = useAttributes(categoryId);

  const onSubmit = form.handleSubmit(async (v) => {
    setError(null);
    setSaved(false);
    const body = {
      categoryId: v.categoryId,
      brandId: v.brandId || null,
      packConfigId: v.unitKind === 'PACKED' ? v.packConfigId || null : null,
      article: v.article,
      name: v.name,
      color: v.color,
      unitKind: v.unitKind as UnitKind,
      minStock: v.minStock ? Number.parseInt(v.minStock, 10) : null,
      isActive: v.isActive,
      attributes: attributes
        .filter((a) => v.attributes[a.id]?.trim())
        .map((a) => ({ attributeDefinitionId: a.id, value: v.attributes[a.id]!.trim() })),
    };
    try {
      const saved = product
        ? await catalogApi.updateProduct(product.id, body)
        : await catalogApi.createProduct(body);
      queryClient.setQueryData(qk.product(saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: qk.packConfigs });
      if (!product) router.replace(`/catalog/products/${saved.id}`);
      else setSaved(true);
    } catch (e) {
      setError(e);
    }
  });

  const errs = form.formState.errors;
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card title={product ? `${product.name} · ${product.article}` : t('catalog.newProduct')}>
        <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2" noValidate>
          <fieldset disabled={!canManage} className="contents">
            <Field label={t('catalog.article')} error={errs.article?.message}>
              {(id) => <Input id={id} {...form.register('article')} />}
            </Field>
            <Field label={t('catalog.color')}>
              {(id) => <Input id={id} {...form.register('color')} />}
            </Field>
            <Field label={t('common.name')} error={errs.name?.message} className="sm:col-span-2">
              {(id) => <Input id={id} {...form.register('name')} />}
            </Field>
            <Field label={t('catalog.category')} error={errs.categoryId?.message}>
              {(id) => (
                <Select id={id} {...form.register('categoryId')}>
                  <option value="">{t('common.select')}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t('catalog.brand')}>
              {(id) => (
                <Select id={id} {...form.register('brandId')}>
                  <option value="">{t('catalog.noBrand')}</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t('catalog.unitKind')}>
              {(id) => (
                <Select id={id} {...form.register('unitKind')}>
                  <option value="PACKED">{t('enums.unitKind.PACKED')}</option>
                  <option value="PIECE">{t('enums.unitKind.PIECE')}</option>
                </Select>
              )}
            </Field>
            {unitKind === 'PACKED' ? (
              <Field label={t('catalog.packConfig')} error={errs.packConfigId?.message}>
                {(id) => (
                  <Select id={id} {...form.register('packConfigId')}>
                    <option value="">{t('common.select')}</option>
                    {packConfigs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.items.map((i) => `${i.size}×${i.quantity}`).join(', ')})
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            ) : (
              <div />
            )}
            <Field label={t('catalog.minStock')} error={errs.minStock?.message}>
              {(id) => <Input id={id} inputMode="numeric" {...form.register('minStock')} />}
            </Field>
            <div className="flex items-end">
              <Checkbox
                label={t('common.isActive')}
                checked={form.watch('isActive')}
                onChange={(v) => form.setValue('isActive', v)}
                disabled={!canManage}
              />
            </div>
            {attributes.length ? (
              <div className="sm:col-span-2">
                <p className="mb-2 text-xs font-medium text-slate-600">{t('catalog.attributes')}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {attributes.map((a) => (
                    <Field key={a.id} label={a.name}>
                      {(id) => <Input id={id} {...form.register(`attributes.${a.id}`)} />}
                    </Field>
                  ))}
                </div>
              </div>
            ) : null}
          </fieldset>
          <div className="flex flex-col gap-2 sm:col-span-2">
            {error ? <ErrorBox error={error} /> : null}
            {saved ? <SuccessBox>{t('common.saved')}</SuccessBox> : null}
            {canManage ? (
              <div>
                <Button type="submit" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting ? t('common.saving') : t('common.save')}
                </Button>
              </div>
            ) : null}
          </div>
        </form>
      </Card>
      {product ? (
        <div className="flex flex-col gap-4">
          <PricesCard product={product} />
          {canManage ? <ImageCard product={product} /> : null}
        </div>
      ) : null}
    </div>
  );
}

interface SizeDraft {
  size: string;
  wholesaleUnitPrice: string;
  retailUnitPrice: string;
  isActive: boolean;
}

function PricesCard({ product }: { product: Product }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const editable = can('price.manage');
  const [currency, setCurrency] = useState<Currency>(product.priceCurrency);
  const [packPrice, setPackPrice] = useState(product.wholesalePackPrice ?? '');
  const [retail, setRetail] = useState(product.retailUnitPrice ?? '');
  const [sizes, setSizes] = useState<SizeDraft[]>(
    product.sizes.length
      ? product.sizes.map((s) => ({ ...s }))
      : [{ size: '', wholesaleUnitPrice: '', retailUnitPrice: '', isActive: true }],
  );
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const packed = product.unitKind === 'PACKED';
  const valid = packed
    ? isValidMoneyInput(packPrice) && isValidMoneyInput(retail)
    : sizes.length > 0 &&
      sizes.every(
        (s) => isValidMoneyInput(s.wholesaleUnitPrice) && isValidMoneyInput(s.retailUnitPrice),
      ) &&
      new Set(sizes.map((s) => s.size.trim())).size === sizes.length;

  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const updated = await catalogApi.setPrices(product.id, {
        priceCurrency: currency,
        ...(packed
          ? {
              wholesalePackPrice: parseMoneyInput(packPrice),
              retailUnitPrice: parseMoneyInput(retail),
            }
          : {
              sizes: sizes.map(
                (s): ProductSize => ({
                  size: s.size.trim(),
                  wholesaleUnitPrice: parseMoneyInput(s.wholesaleUnitPrice) ?? '0.00',
                  retailUnitPrice: parseMoneyInput(s.retailUnitPrice) ?? '0.00',
                  isActive: s.isActive,
                }),
              ),
            }),
      });
      queryClient.setQueryData(qk.product(product.id), updated);
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      setSaved(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const updateSize = (i: number, patch: Partial<SizeDraft>) =>
    setSizes(sizes.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <Card title={t('catalog.prices')}>
      <fieldset disabled={!editable} className="flex flex-col gap-3">
        <Field label={t('catalog.priceCurrency')}>
          {(id) => <CurrencySelect id={id} value={currency} onChange={setCurrency} />}
        </Field>
        {packed ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('catalog.wholesalePackPrice')}>
              {(id) => (
                <Input
                  id={id}
                  inputMode="decimal"
                  value={packPrice}
                  onChange={(e) => setPackPrice(e.target.value)}
                />
              )}
            </Field>
            <Field label={t('catalog.retailUnitPrice')}>
              {(id) => (
                <Input
                  id={id}
                  inputMode="decimal"
                  value={retail}
                  onChange={(e) => setRetail(e.target.value)}
                />
              )}
            </Field>
            <p className="text-sm text-slate-600 sm:col-span-2">
              {t('catalog.wholesaleUnitPrice')}:{' '}
              <MoneyText value={product.wholesaleUnitPrice} currency={product.priceCurrency} />
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-slate-500">{t('catalog.sizeHint')}</p>
            <Table>
              <thead>
                <tr>
                  <Th>{t('common.size')}</Th>
                  <Th>{t('catalog.wholesaleUnitPrice')}</Th>
                  <Th>{t('catalog.retailUnitPrice')}</Th>
                  <Th>{t('common.active')}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {sizes.map((s, i) => (
                  <tr key={i}>
                    <Td>
                      <Input
                        aria-label={t('common.size')}
                        value={s.size}
                        onChange={(e) => updateSize(i, { size: e.target.value })}
                      />
                    </Td>
                    <Td>
                      <Input
                        aria-label={t('catalog.wholesaleUnitPrice')}
                        inputMode="decimal"
                        value={s.wholesaleUnitPrice}
                        onChange={(e) => updateSize(i, { wholesaleUnitPrice: e.target.value })}
                      />
                    </Td>
                    <Td>
                      <Input
                        aria-label={t('catalog.retailUnitPrice')}
                        inputMode="decimal"
                        value={s.retailUnitPrice}
                        onChange={(e) => updateSize(i, { retailUnitPrice: e.target.value })}
                      />
                    </Td>
                    <Td>
                      <input
                        type="checkbox"
                        aria-label={t('common.active')}
                        checked={s.isActive}
                        onChange={(e) => updateSize(i, { isActive: e.target.checked })}
                      />
                    </Td>
                    <Td>
                      {sizes.length > 1 ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setSizes(sizes.filter((_, j) => j !== i))}
                        >
                          ✕
                        </Button>
                      ) : null}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setSizes([
                    ...sizes,
                    { size: '', wholesaleUnitPrice: '', retailUnitPrice: '', isActive: true },
                  ])
                }
              >
                + {t('catalog.addSize')}
              </Button>
            </div>
          </div>
        )}
        {error ? <ErrorBox error={error} /> : null}
        {saved ? <SuccessBox>{t('common.saved')}</SuccessBox> : null}
        {editable ? (
          <div>
            <Button onClick={() => void save()} disabled={!valid || busy}>
              {busy ? t('common.saving') : t('catalog.savePrices')}
            </Button>
          </div>
        ) : null}
      </fieldset>
    </Card>
  );
}

function ImageCard({ product }: { product: Product }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Card title={t('catalog.image')}>
      <div className="flex flex-col gap-3">
        {product.imageFileId ? (
          // eslint-disable-next-line @next/next/no-img-element -- BFF orqali token bilan beriladi
          <img
            src={fileUrl(product.imageFileId) ?? undefined}
            alt={product.name}
            className="h-40 w-40 rounded border border-slate-200 object-contain"
          />
        ) : null}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setDone(false);
          }}
        />
        {error ? <ErrorBox error={error} /> : null}
        {done ? <SuccessBox>{t('catalog.imageUploaded')}</SuccessBox> : null}
        <div>
          <Button
            variant="secondary"
            disabled={!file || busy}
            onClick={async () => {
              if (!file) return;
              setBusy(true);
              setError(null);
              try {
                const updated = await catalogApi.uploadImage(product.id, file);
                queryClient.setQueryData(qk.product(product.id), updated);
                setDone(true);
              } catch (e) {
                setError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('catalog.uploadImage')}
          </Button>
        </div>
      </div>
    </Card>
  );
}
