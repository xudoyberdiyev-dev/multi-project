'use client';

import { PageHeader } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { ProductEditor } from '../product-editor';

export default function NewProductPage() {
  const { t } = useI18n();
  return (
    <div>
      <PageHeader title={t('catalog.newProduct')} />
      <ProductEditor />
    </div>
  );
}
