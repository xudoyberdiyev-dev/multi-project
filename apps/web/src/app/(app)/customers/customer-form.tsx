'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ErrorBox } from '@/components/common';
import { DuplicateDialog, useDuplicateGuard } from '@/components/duplicate';
import { Button, Card, Checkbox, Field, Input, Select, Textarea } from '@/components/ui';
import { customersApi } from '@/lib/api/endpoints';
import type { CustomerDetail, CustomerInput } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { qk } from '@/lib/queries';

export const PHONE_RE = /^\+[1-9]\d{7,14}$/;

/** S-42 Mijoz qo'shish/tahrirlash; telefon takrorlansa — "Baribir saqlash". */
export function CustomerForm({ customer }: { customer?: CustomerDetail }) {
  const { t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const schema = z.object({
    name: z.string().trim().min(1, t('common.required')).max(200),
    phone: z
      .string()
      .trim()
      .refine((v) => v === '' || v === '+998' || PHONE_RE.test(v), t('common.invalidPhone')),
    type: z.enum(['WHOLESALE', 'RETAIL']),
    smsMode: z.enum(['MANUAL', 'AUTO']),
    defaultDueDays: z.string().regex(/^\d{0,3}$/, t('common.positiveInt')),
    note: z.string().max(1000),
    isActive: z.boolean(),
  });
  type Values = z.infer<typeof schema>;
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: customer?.name ?? '',
      phone: customer?.phone ?? '+998',
      type: customer?.type ?? 'RETAIL',
      smsMode: customer?.smsMode ?? 'MANUAL',
      defaultDueDays: customer?.defaultDueDays?.toString() ?? '',
      note: customer?.note ?? '',
      isActive: customer?.isActive ?? true,
    },
  });
  const guard = useDuplicateGuard(
    (input: CustomerInput) =>
      customer ? customersApi.update(customer.id, input) : customersApi.create(input),
    (saved) => {
      // POST/PATCH qisqa shaklni qaytaradi (totals, overdue yo'q) — kartochka qayta o'qiladi.
      void queryClient.invalidateQueries({ queryKey: qk.customer(saved.id) });
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
      router.push(`/customers/${saved.id}`);
    },
  );
  const onSubmit = form.handleSubmit((v) =>
    guard.submit({
      name: v.name,
      phone: v.phone && v.phone !== '+998' ? v.phone : null,
      type: v.type,
      smsMode: v.smsMode,
      defaultDueDays: v.defaultDueDays ? Number.parseInt(v.defaultDueDays, 10) : null,
      note: v.note.trim() || null,
      isActive: v.isActive,
    }),
  );
  const errs = form.formState.errors;
  return (
    <Card>
      <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2" noValidate>
        <Field label={t('common.name')} error={errs.name?.message}>
          {(id) => <Input id={id} {...form.register('name')} />}
        </Field>
        <Field label={t('common.phone')} error={errs.phone?.message}>
          {(id) => <Input id={id} type="tel" {...form.register('phone')} />}
        </Field>
        <Field label={t('common.type')}>
          {(id) => (
            <Select id={id} {...form.register('type')}>
              <option value="RETAIL">{t('enums.customerType.RETAIL')}</option>
              <option value="WHOLESALE">{t('enums.customerType.WHOLESALE')}</option>
            </Select>
          )}
        </Field>
        <Field label={t('customers.smsMode')}>
          {(id) => (
            <Select id={id} {...form.register('smsMode')}>
              <option value="MANUAL">{t('enums.smsMode.MANUAL')}</option>
              <option value="AUTO">{t('enums.smsMode.AUTO')}</option>
            </Select>
          )}
        </Field>
        <Field label={t('customers.defaultDueDays')} error={errs.defaultDueDays?.message}>
          {(id) => <Input id={id} inputMode="numeric" {...form.register('defaultDueDays')} />}
        </Field>
        <div className="flex items-end">
          <Checkbox
            label={t('common.isActive')}
            checked={form.watch('isActive')}
            onChange={(v) => form.setValue('isActive', v)}
          />
        </div>
        <Field label={t('common.note')} className="sm:col-span-2">
          {(id) => <Textarea id={id} rows={3} {...form.register('note')} />}
        </Field>
        <div className="flex flex-col gap-2 sm:col-span-2">
          {guard.error ? <ErrorBox error={guard.error} /> : null}
          <div>
            <Button type="submit" disabled={guard.busy}>
              {guard.busy ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        </div>
      </form>
      <DuplicateDialog {...guard.dialogProps} />
    </Card>
  );
}
