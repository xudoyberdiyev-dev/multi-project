import type { SaleKind } from '@multishop/shared/api-types';
import { formatDateTime } from '@multishop/shared/format';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSession } from '../../auth/session';
import { useI18n } from '../../i18n';
import type { SalesStackParams } from '../../navigation/types';
import { useEndpoints } from '../../services';
import { colors, space } from '../../theme';
import {
  Badge,
  Button,
  Card,
  Chips,
  Empty,
  ErrorView,
  Loading,
  Txt,
  useMoney,
} from '../../ui/components';
import { useCursorList } from '../../ui/hooks';

type Props = NativeStackScreenProps<SalesStackParams, 'SalesList'>;
type KindFilter = SaleKind | 'ALL';

/** S-20 Savdolar ro'yxati. */
export function SalesListScreen({ navigation }: Props) {
  const { t } = useI18n();
  const session = useSession();
  const api = useEndpoints();
  const money = useMoney();
  const [kind, setKind] = useState<KindFilter>('ALL');
  const canView = session.can('sale.view');
  const list = useCursorList(
    ['sales', kind],
    (cursor) => api.sales.list({ cursor, limit: 30, saleKind: kind === 'ALL' ? undefined : kind }),
    canView,
  );

  return (
    <FlatList
      style={styles.list}
      contentContainerStyle={styles.content}
      data={canView ? list.items : []}
      keyExtractor={(s) => s.id}
      ListHeaderComponent={
        <>
          {session.can('sale.create') ? (
            <Button
              title={t('sales.new')}
              onPress={() => navigation.navigate('NewSale')}
              testID="sales-new"
            />
          ) : null}
          {canView ? (
            <Chips<KindFilter>
              value={kind}
              onChange={setKind}
              options={[
                { value: 'ALL', label: t('common.all') },
                { value: 'RETAIL', label: t('enums.saleKind.RETAIL') },
                { value: 'WHOLESALE', label: t('enums.saleKind.WHOLESALE') },
              ]}
            />
          ) : null}
          {list.error ? <ErrorView error={list.error} onRetry={() => void list.refetch()} /> : null}
          {canView && list.isLoading ? <Loading /> : null}
        </>
      }
      ListEmptyComponent={
        canView && !list.isLoading && !list.error ? <Empty text={t('sales.empty')} /> : undefined
      }
      onEndReached={() => list.hasNextPage && void list.fetchNextPage()}
      refreshing={list.isRefetching}
      onRefresh={canView ? () => void list.refetch() : undefined}
      renderItem={({ item }) => (
        <Card onPress={() => navigation.navigate('SaleDetail', { id: item.id })}>
          <View style={styles.row}>
            <Txt variant="h2">{t('common.number', { number: item.number })}</Txt>
            <Txt variant="h2">{money(item.total, item.currency)}</Txt>
          </View>
          <View style={styles.row}>
            <Txt variant="small">
              {formatDateTime(item.documentDate)} · {t(`enums.saleKind.${item.saleKind}`)}
              {item.customerName ? ` · ${item.customerName}` : ''}
            </Txt>
            {item.status === 'CANCELLED' ? (
              <Badge text={t('enums.documentStatus.CANCELLED')} tone="danger" />
            ) : null}
          </View>
        </Card>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.sm,
  },
});
