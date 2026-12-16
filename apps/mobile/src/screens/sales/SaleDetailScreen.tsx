import type { ReceiptFormat } from '@multishop/shared/api-types';
import { RECEIPT_FORMATS } from '@multishop/shared/api-types';
import { formatDate, formatDateTime } from '@multishop/shared/format';
import { isPositive } from '@multishop/shared/money';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { shareReceipt, ShareUnavailableError } from '../../api/receipt';
import { useSession } from '../../auth/session';
import { useI18n } from '../../i18n';
import type { SalesStackParams } from '../../navigation/types';
import { productLabel, useProductsMap } from '../../queries';
import { useEndpoints } from '../../services';
import {
  Badge,
  Banner,
  Button,
  Card,
  Chips,
  ErrorView,
  KeyValue,
  Loading,
  Screen,
  Section,
  Txt,
  useMoney,
} from '../../ui/components';

type Props = NativeStackScreenProps<SalesStackParams, 'SaleDetail'>;

/** S-27 Savdo tafsiloti + S-26 chek (PDF → ulashish). */
export function SaleDetailScreen({ route }: Props) {
  const { t, locale } = useI18n();
  const session = useSession();
  const api = useEndpoints();
  const money = useMoney();
  const { id } = route.params;
  const sale = useQuery({ queryKey: ['sale', id], queryFn: () => api.sales.get(id) });
  const products = useProductsMap(sale.data?.lines.map((l) => l.productId) ?? []);
  const [format, setFormat] = useState<ReceiptFormat>('80');
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState<unknown>(null);
  const [unavailable, setUnavailable] = useState(false);

  if (sale.isLoading) return <Loading />;
  if (sale.error || !sale.data) {
    return (
      <Screen>
        <ErrorView error={sale.error} onRetry={() => void sale.refetch()} />
      </Screen>
    );
  }
  const s = sale.data;
  const showCost = session.can('cost.view');

  const share = async () => {
    setSharing(true);
    setShareError(null);
    setUnavailable(false);
    try {
      await shareReceipt(api, s.id, s.number, format, locale, t('sales.receiptShare'));
    } catch (e) {
      if (e instanceof ShareUnavailableError) setUnavailable(true);
      else setShareError(e);
    } finally {
      setSharing(false);
    }
  };

  return (
    <Screen refreshing={sale.isRefetching} onRefresh={() => void sale.refetch()}>
      <Txt variant="title">{t('common.number', { number: s.number })}</Txt>
      {s.status === 'CANCELLED' ? <Badge text={t('sales.cancelled')} tone="danger" /> : null}
      <Card>
        <KeyValue label={t('common.date')} value={formatDateTime(s.documentDate)} />
        <KeyValue label={t('sales.kind')} value={t(`enums.saleKind.${s.saleKind}`)} />
        <KeyValue
          label={t('common.customer')}
          value={s.receipt.customer?.name ?? t('common.none')}
        />
        {s.currency === 'USD' ? (
          <KeyValue label={t('common.currency')} value={`USD · ${s.rate}`} />
        ) : null}
      </Card>

      <Section title={t('sales.lines')}>
        {s.lines.map((l) => (
          <Card key={l.id}>
            <Txt variant="h2">
              {productLabel(products.get(l.productId)) || l.productId.slice(0, 8)}
            </Txt>
            <Txt variant="small">
              {t(`enums.lineMode.${l.mode}`)}
              {l.size ? ` · ${l.size}` : ''} · {l.quantity}
            </Txt>
            <KeyValue label={t('sales.amount')} value={money(l.amount, s.currency)} />
            {isPositive(l.discountAmount) ? (
              <KeyValue
                label={t('sales.discountTotal')}
                value={money(l.discountAmount, s.currency)}
              />
            ) : null}
          </Card>
        ))}
      </Section>

      <Card testID="sale-detail-totals">
        <KeyValue label={t('sales.subtotal')} value={money(s.subtotal, s.currency)} />
        {isPositive(s.discountTotal) ? (
          <KeyValue label={t('sales.discountTotal')} value={money(s.discountTotal, s.currency)} />
        ) : null}
        <KeyValue label={t('common.total')} value={money(s.total, s.currency)} />
        {s.payments.map((p) => (
          <KeyValue
            key={p.id}
            label={t(`enums.paymentMethod.${p.method}`)}
            value={money(p.amount, p.currency)}
          />
        ))}
        {isPositive(s.advanceUsed) ? (
          <KeyValue label={t('sales.advanceUsed')} value={money(s.advanceUsed, s.currency)} />
        ) : null}
        <KeyValue
          label={t('sales.debt')}
          value={money(s.debt, s.currency)}
          tone={isPositive(s.debt) ? 'danger' : undefined}
        />
        {s.dueDate ? <KeyValue label={t('sales.dueDate')} value={formatDate(s.dueDate)} /> : null}
        {showCost && s.profit !== undefined ? (
          <KeyValue label={t('sales.profit')} value={money(s.profit, s.currency)} tone="muted" />
        ) : null}
      </Card>

      <Section title={t('sales.receipt')}>
        <Chips<ReceiptFormat>
          value={format}
          onChange={setFormat}
          options={RECEIPT_FORMATS.map((f) => ({ value: f, label: f === 'a4' ? 'A4' : `${f} mm` }))}
        />
        {unavailable ? <Banner text={t('sales.shareUnavailable')} tone="danger" /> : null}
        {shareError ? <ErrorView error={shareError} /> : null}
        <Button
          title={t('sales.receiptShare')}
          onPress={() => void share()}
          loading={sharing}
          testID="receipt-share"
        />
      </Section>
    </Screen>
  );
}
