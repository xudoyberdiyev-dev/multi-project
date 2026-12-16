'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ErrorBox } from '@/components/common';
import { DuplicateDialog, useDuplicateGuard } from '@/components/duplicate';
import { Button, Card, Checkbox, Field, Input, Textarea } from '@/components/ui';
import { suppliersApi } from '@/lib/api/endpoints';
import type { SupplierDetail, SupplierInput } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { qk } from '@/lib/queries';
import { PHONE_RE } from '../customers/customer-form';

/** S-52 Yetkazib beruvchi qo'shish/tahrirlash (telefon takrorlansa — ogohlantirish). */
export function SupplierForm({ supplier }: { supplier?: SupplierDetail }) {
  const { t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState(supplier?.name ?? '');
  const [phone, setPhone] = useState(supplier?.phone ?? '+998');
  const [note, setNote] = useState(supplier?.note ?? '');
  const [isActive, setIsActive] = useState(supplier?.isActive ?? true);
  const phoneValue = phone.trim() === '' || phone.trim() === '+998' ? null : phone.trim();
  const phoneError = phoneValue && !PHONE_RE.test(phoneValue) ? t('common.invalidPhone') : null;
  const guard = useDuplicateGuard(
    (input: SupplierInput) =>
      supplier ? suppliersApi.update(supplier.id, input) : suppliersApi.create(input),
    (saved) => {
      // POST/PATCH kartochka `totals` siz qaytaradi — qayta o'qiladi.
      void queryClient.invalidateQueries({ queryKey: qk.supplier(saved.id) });
      void queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      router.push(`/suppliers/${saved.id}`);
    },
  );
  const valid = name.trim().length > 0 && !phoneError;
  return (
    <Card>
      <form
        className="grid gap-3 sm:grid-cols-2"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (valid)
            void guard.submit({
              name: name.trim(),
              phone: phoneValue,
              note: note.trim() || null,
              isActive,
            });
        }}
      >
        <Field label={t('common.name')} error={name || !guard.error ? null : t('common.required')}>
          {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label={t('common.phone')} error={phoneError}>
          {(id) => (
            <Input id={id} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          )}
        </Field>
        <Field label={t('common.note')} className="sm:col-span-2">
          {(id) => (
            <Textarea id={id} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          )}
        </Field>
        <Checkbox label={t('common.isActive')} checked={isActive} onChange={setIsActive} />
        <div className="flex flex-col gap-2 sm:col-span-2">
          {guard.error ? <ErrorBox error={guard.error} /> : null}
          <div>
            <Button type="submit" disabled={!valid || guard.busy}>
              {guard.busy ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        </div>
      </form>
      <DuplicateDialog {...guard.dialogProps} />
    </Card>
  );
}
