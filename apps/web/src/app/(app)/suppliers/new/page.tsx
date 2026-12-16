'use client';

import { PageHeader } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { SupplierForm } from '../supplier-form';

export default function NewSupplierPage() {
  const { t } = useI18n();
  return (
    <div className="max-w-3xl">
      <PageHeader title={t('suppliers.new')} />
      <SupplierForm />
    </div>
  );
}
