import { isPositive } from '@multishop/shared/money';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useI18n } from '../../i18n';
import type { CustomersStackParams } from '../../navigation/types';
import { useEndpoints } from '../../services';
import { colors, space } from '../../theme';
import {
  Badge,
  Card,
  Chips,
  Empty,
  ErrorView,
  Field,
  Loading,
  Txt,
  useMoney,
} from '../../ui/components';
import { useCursorList, useDebounced } from '../../ui/hooks';

type Props = NativeStackScreenProps<CustomersStackParams, 'CustomersList'>;
type Sort = 'name' | 'debt';

/** S-40 Mijozlar: qidiruv, qarz bo'yicha tartib, har valyutada qarz/avans. */
export function CustomersListScreen({ navigation, route }: Props) {
  const { t } = useI18n();
  const api = useEndpoints();
  const money = useMoney();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>(route.params?.sort ?? 'name');
  const q = useDebounced(query.trim());

  // Boshqa ekrandan (masalan, Bosh sahifadan) yangi tartib bilan ochilganda.
  const [paramSort, setParamSort] = useState(route.params?.sort);
  if (route.params?.sort !== paramSort) {
    setParamSort(route.params?.sort);
    if (route.params?.sort) setSort(route.params.sort);
  }

  const list = useCursorList(['customers', q, sort], (cursor) =>
    api.customers.list({ cursor, limit: 30, q: q || undefined, sort }),
  );

  return (
    <FlatList
      style={styles.list}
      contentContainerStyle={styles.content}
      data={list.items}
      keyExtractor={(c) => c.id}
      ListHeaderComponent={
        <>
          <Field
            value={query}
            onChangeText={setQuery}
            placeholder={t('customers.search')}
            autoCapitalize="none"
            testID="customers-search"
          />
          <Chips<Sort>
            value={sort}
            onChange={setSort}
            options={[
              { value: 'name', label: t('customers.sortName') },
              { value: 'debt', label: t('customers.sortDebt') },
            ]}
          />
          {list.error ? <ErrorView error={list.error} onRetry={() => void list.refetch()} /> : null}
          {list.isLoading ? <Loading /> : null}
        </>
      }
      ListEmptyComponent={
        !list.isLoading && !list.error ? <Empty text={t('customers.empty')} /> : undefined
      }
      onEndReached={() => list.hasNextPage && void list.fetchNextPage()}
      refreshing={list.isRefetching}
      onRefresh={() => void list.refetch()}
      renderItem={({ item }) => {
        const debts = item.balances.filter((b) => isPositive(b.debt));
        const overdue = item.balances.some((b) => isPositive(b.overdueDebt));
        return (
          <Card onPress={() => navigation.navigate('CustomerDetail', { id: item.id })}>
            <View style={styles.row}>
              <Txt variant="h2" style={styles.flex}>
                {item.name}
              </Txt>
              {overdue ? <Badge text={t('dashboard.overdue')} tone="danger" /> : null}
            </View>
            {item.phone ? <Txt variant="small">{item.phone}</Txt> : null}
            {debts.length ? (
              debts.map((b) => (
                <Txt key={b.currency} style={styles.debt}>
                  {t('customers.debt')}: {money(b.debt, b.currency)}
                </Txt>
              ))
            ) : (
              <Txt variant="small">{t('customers.noDebt')}</Txt>
            )}
          </Card>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  debt: { color: colors.danger, fontWeight: '600' },
});
