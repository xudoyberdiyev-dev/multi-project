import { formatDate } from '@multishop/shared/format';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';
import { useSession } from '../../auth/session';
import { useI18n } from '../../i18n';
import type { HomeStackParams } from '../../navigation/types';
import { qk } from '../../queries';
import { useEndpoints } from '../../services';
import { colors, space } from '../../theme';
import {
  Badge,
  Button,
  Card,
  ErrorView,
  KeyValue,
  Loading,
  Screen,
  Txt,
  useMoney,
} from '../../ui/components';

type Props = NativeStackScreenProps<HomeStackParams, 'Home'>;

/** S-10 Bosh sahifa: bugungi savdo/foyda, pul qoldig'i, muddati o'tgan qarzlar, kam qoldiq, kurs. */
export function HomeScreen({ navigation }: Props) {
  const { t } = useI18n();
  const session = useSession();
  const api = useEndpoints();
  const money = useMoney();
  const canDashboard = session.can('dashboard.view');
  const canNotifications = session.can('notification.view');

  const dashboard = useQuery({
    queryKey: qk.dashboard,
    queryFn: api.dashboard.get,
    enabled: canDashboard,
  });
  const unread = useQuery({
    queryKey: qk.unread,
    queryFn: api.notifications.unreadCount,
    enabled: canNotifications,
    refetchInterval: 60_000,
  });

  const d = dashboard.data;
  const unreadCount = unread.data?.count ?? 0;
  const goTab = (tab: 'SalesTab' | 'StockTab' | 'CustomersTab', screen: string, params?: object) =>
    navigation.getParent()?.navigate(tab, { screen, params });

  return (
    <Screen
      refreshing={dashboard.isRefetching}
      onRefresh={() => {
        void dashboard.refetch();
        void unread.refetch();
      }}
    >
      {canNotifications ? (
        <Card onPress={() => navigation.navigate('Notifications')} testID="home-notifications">
          <View style={styles.row}>
            <Txt variant="h2">{t('dashboard.notifications')}</Txt>
            {unreadCount > 0 ? <Badge text={String(unreadCount)} tone="danger" /> : null}
          </View>
        </Card>
      ) : null}

      {session.can('sale.create') ? (
        <Button
          title={t('dashboard.newSale')}
          onPress={() => goTab('SalesTab', 'NewSale')}
          testID="home-new-sale"
        />
      ) : null}

      {!canDashboard ? null : dashboard.isLoading ? (
        <Loading />
      ) : dashboard.error ? (
        <ErrorView error={dashboard.error} onRetry={() => void dashboard.refetch()} />
      ) : d ? (
        <>
          <Card testID="kpi-sales">
            <Txt variant="muted">{t('dashboard.salesToday')}</Txt>
            {d.salesToday.map((s) => (
              <View key={s.currency} style={styles.row}>
                <Txt variant="big">{money(s.total, s.currency)}</Txt>
                <Txt variant="small">{t('dashboard.salesCount', { count: s.count })}</Txt>
              </View>
            ))}
          </Card>

          {d.profitToday && session.can('cost.view') ? (
            <Card testID="kpi-profit">
              <Txt variant="muted">{t('dashboard.profitToday')}</Txt>
              {d.profitToday.map((p) => (
                <Txt key={p.currency} variant="big">
                  {money(p.amount, p.currency)}
                </Txt>
              ))}
            </Card>
          ) : null}

          <Card testID="kpi-cash">
            <Txt variant="muted">{t('dashboard.cash')}</Txt>
            {d.cashBalances.map((c) => (
              <KeyValue
                key={`${c.method}-${c.currency}`}
                label={t(`enums.paymentMethod.${c.method}`)}
                value={money(c.amount, c.currency)}
              />
            ))}
          </Card>

          <Card
            testID="kpi-overdue"
            onPress={
              session.can('customer.view')
                ? () => goTab('CustomersTab', 'CustomersList', { sort: 'debt' })
                : undefined
            }
          >
            <Txt variant="muted">{t('dashboard.overdue')}</Txt>
            <Txt variant="h2">{t('dashboard.overdueCount', { count: d.overdueDebts.count })}</Txt>
            {d.overdueDebts.totals.map((x) => (
              <Txt key={x.currency} variant="big" style={styles.danger}>
                {money(x.amount, x.currency)}
              </Txt>
            ))}
          </Card>

          <Card
            testID="kpi-low-stock"
            onPress={
              session.can('stock.view')
                ? () => goTab('StockTab', 'StockList', { lowOnly: true })
                : undefined
            }
          >
            <KeyValue
              label={t('dashboard.lowStock')}
              value={t('dashboard.lowStockCount', { count: d.lowStockCount })}
              tone={d.lowStockCount > 0 ? 'danger' : undefined}
            />
          </Card>

          <Card testID="kpi-rate">
            <KeyValue
              label={t('dashboard.rate')}
              value={d.rate ? `1 $ = ${money(d.rate.rate, 'UZS')}` : t('dashboard.rateMissing')}
            />
            {d.rate?.isStale ? (
              <Badge
                text={t('dashboard.rateStale', { date: formatDate(d.rate.date) })}
                tone="warning"
              />
            ) : null}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.sm,
  },
  danger: { color: colors.danger },
});
