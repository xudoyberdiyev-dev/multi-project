import type { Notification } from '@multishop/shared/api-types';
import { formatDateTime } from '@multishop/shared/format';
import { describeNotification } from '@multishop/shared/notifications';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FlatList, StyleSheet, View } from 'react-native';
import { useI18n } from '../../i18n';
import type { HomeStackParams } from '../../navigation/types';
import { qk } from '../../queries';
import { useEndpoints } from '../../services';
import { colors, space } from '../../theme';
import { Badge, Button, Card, Empty, ErrorView, Loading, Txt } from '../../ui/components';
import { useCursorList } from '../../ui/hooks';

type Props = NativeStackScreenProps<HomeStackParams, 'Notifications'>;

/** S-11 Xabarnomalar: yig'ma eslatmalar, o'qildi deb belgilash. */
export function NotificationsScreen({ navigation }: Props) {
  const { t } = useI18n();
  const api = useEndpoints();
  const queryClient = useQueryClient();
  const list = useCursorList(['notifications', 'list'], (cursor) =>
    api.notifications.list({ cursor, limit: 30 }),
  );
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    void queryClient.invalidateQueries({ queryKey: qk.unread });
  };
  const markRead = useMutation({ mutationFn: api.notifications.read, onSuccess: refresh });
  const markAll = useMutation({ mutationFn: api.notifications.readAll, onSuccess: refresh });

  const open = (n: Notification) => {
    if (!n.readAt) markRead.mutate(n.id);
    const parent = navigation.getParent();
    if (n.type === 'LOW_STOCK')
      parent?.navigate('StockTab', { screen: 'StockList', params: { lowOnly: true } });
    else if (n.type === 'OVERDUE_DEBT')
      parent?.navigate('CustomersTab', { screen: 'CustomersList', params: { sort: 'debt' } });
  };

  if (list.isLoading) return <Loading />;
  return (
    <FlatList
      style={styles.list}
      contentContainerStyle={styles.content}
      data={list.items}
      keyExtractor={(n) => n.id}
      ListHeaderComponent={
        <>
          {list.error ? <ErrorView error={list.error} onRetry={() => void list.refetch()} /> : null}
          {list.items.some((n) => !n.readAt) ? (
            <Button
              title={t('notifications.markAllRead')}
              variant="secondary"
              onPress={() => markAll.mutate()}
              loading={markAll.isPending}
            />
          ) : null}
        </>
      }
      ListEmptyComponent={list.error ? undefined : <Empty text={t('notifications.empty')} />}
      onEndReached={() => list.hasNextPage && void list.fetchNextPage()}
      refreshing={list.isRefetching}
      onRefresh={() => void list.refetch()}
      renderItem={({ item }) => (
        <Card onPress={() => open(item)}>
          <View style={styles.head}>
            <Txt variant="h2">{t(`enums.notificationType.${item.type}`)}</Txt>
            {!item.readAt ? <Badge text={t('notifications.unread')} tone="danger" /> : null}
          </View>
          <Txt>{describeNotification(item, t)}</Txt>
          <Txt variant="small">{formatDateTime(item.createdAt)}</Txt>
        </Card>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg },
  head: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: space.xs },
});
