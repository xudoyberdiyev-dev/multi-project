'use client';

import { useParams } from 'next/navigation';
import { ErrorBox } from '@/components/common';
import { PageHeader, Spinner } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { useCustomer } from '@/lib/queries';
import { CustomerForm } from '../../customer-form';

export default function EditCustomerPage() {
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const customer = useCustomer(id, true);
  return (
    <div className="max-w-3xl">
      <PageHeader title={t('customers.editTitle')} />
      {customer.isLoading ? <Spinner label={t('common.loading')} /> : null}
      {customer.error ? <ErrorBox error={customer.error} /> : null}
      {customer.data ? <CustomerForm key={customer.data.id} customer={customer.data} /> : null}
    </div>
  );
}
