'use client';

import { useParams } from 'next/navigation';
import { ErrorBox } from '@/components/common';
import { PageHeader, Spinner } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { useSupplier } from '@/lib/queries';
import { SupplierForm } from '../../supplier-form';

export default function EditSupplierPage() {
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const supplier = useSupplier(id, true);
  return (
    <div className="max-w-3xl">
      <PageHeader title={t('suppliers.editTitle')} />
      {supplier.isLoading ? <Spinner label={t('common.loading')} /> : null}
      {supplier.error ? <ErrorBox error={supplier.error} /> : null}
      {supplier.data ? <SupplierForm key={supplier.data.id} supplier={supplier.data} /> : null}
    </div>
  );
}
