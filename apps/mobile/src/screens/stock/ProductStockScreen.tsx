import { formatDate } from '@multishop/shared/format';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '../../auth/session';
import { useI18n } from '../../i18n';
import type { StockStackParams } from '../../navigation/types';
import { productLabel, useLocations, useProduct } from '../../queries';
import { useEndpoints } from '../../services';
import {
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

type Props = NativeStackScreenProps<StockStackParams, 'ProductStock'>;

const sizes = (items: { size: string; quantity: number }[]) =>
  items.map((i) => `${i.size}×${i.quantity}`).join(', ');

/** S-31 Model qoldig'i: narxlar, to'liq qadoq, ochiq qadoqlar, donalar; partiya tannarxi — cost.view. */
export function ProductStockScreen({ route, navigation }: Props) {
  const { t } = useI18n();
  const session = useSession();
  const api = useEndpoints();
  const money = useMoney();
  const { productId, locationId } = route.params;
  const product = useProduct(productId);
  const locations = useLocations();
  const stock = useQuery({
    queryKey: ['stock', 'product', productId, locationId],
    queryFn: () => api.stock.product(productId, locationId),
  });
  const showCost = session.can('cost.view');

  if (product.isLoading || stock.isLoading) return <Loading />;
  const p = product.data;
  const s = stock.data;
  return (
    <Screen
      refreshing={stock.isRefetching}
      onRefresh={() => {
        void stock.refetch();
        void product.refetch();
      }}
    >
      {product.error ? (
        <ErrorView error={product.error} onRetry={() => void product.refetch()} />
      ) : null}
      {stock.error ? <ErrorView error={stock.error} onRetry={() => void stock.refetch()} /> : null}
      {p ? (
        <Card>
          <Txt variant="title">{productLabel(p)}</Txt>
          <KeyValue label={t('stock.article')} value={p.article} />
          {p.color ? <KeyValue label={t('stock.color')} value={p.color} /> : null}
          <KeyValue
            label={t('common.location')}
            value={locations.data?.find((l) => l.id === locationId)?.name ?? ''}
          />
        </Card>
      ) : null}
      {p ? (
        <Section title={t('stock.prices')}>
          <Card>
            {p.wholesalePackPrice ? (
              <KeyValue
                label={t('stock.wholesalePack')}
                value={money(p.wholesalePackPrice, p.priceCurrency)}
              />
            ) : null}
            {p.retailUnitPrice ? (
              <KeyValue
                label={t('stock.retailUnit')}
                value={money(p.retailUnitPrice, p.priceCurrency)}
              />
            ) : null}
            {p.sizes
              .filter((x) => x.isActive)
              .map((x) => (
                <KeyValue
                  key={x.size}
                  label={`${t('common.size')} ${x.size}`}
                  value={money(x.retailUnitPrice, p.priceCurrency)}
                />
              ))}
          </Card>
        </Section>
      ) : null}
      {s ? (
        <>
          <Card testID="product-stock-summary">
            <KeyValue label={t('stock.fullPacks')} value={s.fullPacks} />
            <KeyValue label={t('stock.pieces')} value={sizes(s.pieces) || '0'} />
          </Card>
          {s.openPacks.length ? (
            <Section title={t('stock.openPacks')}>
              {s.openPacks.map((o) => (
                <Card key={o.id}>
                  <Txt variant="small">{formatDate(o.openedAt)}</Txt>
                  <Txt>{sizes(o.items)}</Txt>
                </Card>
              ))}
            </Section>
          ) : null}
          {showCost && s.batches.length ? (
            <Section title={t('stock.batches')}>
              {s.batches.map((b) => (
                <Card key={b.id}>
                  <Txt variant="small">{formatDate(b.receivedAt)}</Txt>
                  <Txt>
                    {t('stock.fullPacks')}: {b.fullPacks}
                  </Txt>
                  {b.packCost ? (
                    <Txt>{t('stock.batchCost', { cost: money(b.packCost, b.currency) })}</Txt>
                  ) : null}
                </Card>
              ))}
            </Section>
          ) : null}
        </>
      ) : null}
      {session.can('transfer.create') ? (
        <Button
          title={t('stock.transfer')}
          variant="secondary"
          onPress={() => navigation.navigate('Transfer', { productId, fromLocationId: locationId })}
        />
      ) : null}
    </Screen>
  );
}
