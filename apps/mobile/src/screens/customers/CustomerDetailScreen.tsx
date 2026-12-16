import { formatDate } from '@multishop/shared/format';
import { isPositive } from '@multishop/shared/money';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '../../auth/session';
import { useI18n } from '../../i18n';
import type { CustomersStackParams } from '../../navigation/types';
import { useEndpoints } from '../../services';
import {
  Badge,
  Button,
  Card,
  ErrorView,
  KeyValue,
  Loading,
  Screen,
  Section,
  Txt,
  useMoney,
} from '../../ui/components';
import { useCursorList } from '../../ui/hooks';

type Props = NativeStackScreenProps<CustomersStackParams, 'CustomerDetail'>;

/** S-41 Mijoz kartochkasi: qarz/avans (nasiya) har valyutada, jami xarid, tarix lentasi. */
export function CustomerDetailScreen({ route, navigation }: Props) {
  const { t } = useI18n();
  const session = useSession();
  const api = useEndpoints();
  const money = useMoney();
  const { id } = route.params;
  const customer = useQuery({ queryKey: ['customer', id], queryFn: () => api.customers.get(id) });
  const timeline = useCursorList(['customer', id, 'timeline'], (cursor) =>
    api.customers.timeline(id, { cursor, limit: 20 }),
  );

  if (customer.isLoading) return <Loading />;
  const c = customer.data;
  if (customer.error || !c) {
    return (
      <Screen>
        <ErrorView error={customer.error} onRetry={() => void customer.refetch()} />
      </Screen>
    );
  }

  return (
    <Screen
      refreshing={customer.isRefetching}
      onRefresh={() => {
        void customer.refetch();
        void timeline.refetch();
      }}
    >
      <Txt variant="title">{c.name}</Txt>
      <Card>
        {c.phone ? <KeyValue label={t('customers.phone')} value={c.phone} /> : null}
        <KeyValue label={t('customers.type')} value={t(`enums.customerType.${c.type}`)} />
      </Card>

      <Section title={t('customers.debt')}>
        {c.balances.map((b) => (
          <Card key={b.currency} testID={`balance-${b.currency}`}>
            <KeyValue
              label={t('customers.debt')}
              value={money(b.debt, b.currency)}
              tone={isPositive(b.debt) ? 'danger' : undefined}
            />
            {isPositive(b.advance) ? (
              <KeyValue
                label={t('customers.advance')}
                value={money(b.advance, b.currency)}
                tone="success"
              />
            ) : null}
            {isPositive(b.overdueDebt) ? (
              <Badge
                text={t('customers.overdue', { amount: money(b.overdueDebt, b.currency) })}
                tone="danger"
              />
            ) : null}
            {b.oldestDueDate ? (
              <Txt variant="small">
                {t('customers.oldestDue', { date: formatDate(b.oldestDueDate) })}
              </Txt>
            ) : null}
          </Card>
        ))}
        {session.can('payment.receive') ? (
          <Button
            title={t('customers.receivePayment')}
            onPress={() => navigation.navigate('CustomerPayment', { id })}
            testID="customer-receive-payment"
          />
        ) : null}
      </Section>

      {c.totals.length ? (
        <Section title={t('customers.salesTotal')}>
          {c.totals.map((x) => (
            <Card key={x.currency}>
              <KeyValue label={t('customers.salesTotal')} value={money(x.salesTotal, x.currency)} />
              <KeyValue
                label={t('customers.returnsTotal')}
                value={money(x.returnsTotal, x.currency)}
              />
              {session.can('cost.view') && x.profit !== undefined ? (
                <KeyValue
                  label={t('customers.profit')}
                  value={money(x.profit, x.currency)}
                  tone="muted"
                />
              ) : null}
            </Card>
          ))}
        </Section>
      ) : null}

      <Section title={t('customers.timeline')}>
        {timeline.error ? (
          <ErrorView error={timeline.error} onRetry={() => void timeline.refetch()} />
        ) : null}
        {timeline.items.map((item) => (
          <Card key={item.documentId}>
            <KeyValue
              label={`${t(`enums.documentType.${item.type}`)} ${t('common.number', { number: item.number })}`}
              value={money(item.total, item.currency)}
            />
            <Txt variant="small">{formatDate(item.documentDate)}</Txt>
            {item.debtChange.map((d) => (
              <Txt key={d.currency} variant="small">
                {t('customers.debt')}: {d.amount.startsWith('-') ? '' : '+'}
                {money(d.amount, d.currency)}
              </Txt>
            ))}
            {item.status === 'CANCELLED' ? (
              <Badge text={t('enums.documentStatus.CANCELLED')} tone="danger" />
            ) : null}
          </Card>
        ))}
        {timeline.hasNextPage ? (
          <Button
            title={t('common.loadMore')}
            variant="secondary"
            onPress={() => void timeline.fetchNextPage()}
            loading={timeline.isFetchingNextPage}
          />
        ) : null}
      </Section>
    </Screen>
  );
}
