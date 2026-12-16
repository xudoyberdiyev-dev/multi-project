import type { Customer } from '@multishop/shared/api-types';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useI18n } from '../../i18n';
import { useEndpoints } from '../../services';
import { Button, Card, Empty, Field, Loading, Txt } from '../../ui/components';
import { useDebounced } from '../../ui/hooks';

/** Mijoz tanlash (S-21): ism yoki telefon bo'yicha qidiruv. */
export function CustomerPicker({
  selected,
  onSelect,
}: {
  selected: Pick<Customer, 'id' | 'name'> | null;
  onSelect: (c: Pick<Customer, 'id' | 'name'> | null) => void;
}) {
  const { t } = useI18n();
  const api = useEndpoints();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim());
  const list = useQuery({
    queryKey: ['customers', 'picker', q],
    queryFn: () => api.customers.list({ q: q || undefined, limit: 20 }),
    enabled: open,
  });

  if (selected) {
    return (
      <Card>
        <Txt variant="h2">{selected.name}</Txt>
        <Button title={t('sales.removeCustomer')} variant="ghost" onPress={() => onSelect(null)} />
      </Card>
    );
  }
  if (!open) {
    return (
      <Button
        title={t('sales.chooseCustomer')}
        variant="secondary"
        onPress={() => setOpen(true)}
        testID="choose-customer"
      />
    );
  }
  return (
    <Card>
      <Field
        value={query}
        onChangeText={setQuery}
        placeholder={t('customers.search')}
        autoCapitalize="none"
      />
      {list.isLoading ? <Loading /> : null}
      {list.data?.items.length === 0 ? <Empty text={t('customers.empty')} /> : null}
      {list.data?.items.map((c) => (
        <Button
          key={c.id}
          title={c.phone ? `${c.name} · ${c.phone}` : c.name}
          variant="secondary"
          onPress={() => {
            onSelect({ id: c.id, name: c.name });
            setOpen(false);
          }}
        />
      ))}
      <Button title={t('common.close')} variant="ghost" onPress={() => setOpen(false)} />
    </Card>
  );
}
