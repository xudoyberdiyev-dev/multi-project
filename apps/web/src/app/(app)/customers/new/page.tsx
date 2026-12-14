'use client';

import { PageHeader } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { CustomerForm } from '../customer-form';

export default function NewCustomerPage() {
  const { t } = useI18n();
  return (
    <div className="max-w-3xl">
      <PageHeader title={t('customers.new')} />
      <CustomerForm />
    </div>
  );
}
