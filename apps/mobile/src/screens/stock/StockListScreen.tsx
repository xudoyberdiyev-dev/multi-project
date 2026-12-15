import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSession } from '../../auth/session';
import { useI18n } from '../../i18n';
import type { StockStackParams } from '../../navigation/types';
import { productLabel, useLocations, useProductsMap } from '../../queries';
import { BarcodeScannerModal } from '../../scanner/BarcodeScanner';
import { lookupBarcode } from '../../scanner/scan-gate';
import { useEndpoints } from '../../services';
import { colors, space } from '../../theme';
import {
  Badge,
  Banner,
  Button,
  Card,
  Chips,
  Empty,
  ErrorView,
  Field,
  Loading,
  SwitchRow,
  Txt,
  useMoney,
} from '../../ui/components';
import { useCursorList, useDebounced } from '../../ui/hooks';

type Props = NativeStackScreenProps<StockStackParams, 'StockList'>;

/**
 * S-30 Qoldiq: joy bo'yicha, qidiruv (nom/artikul/shtrix-kod), "faqat kam qolganlar"; tannarx faqat
 * cost.view bilan. Kamera skaneri: joy tanlangan bo'lsa — model qoldig'i ochiladi, aks holda ro'yxat
 * shu kod bo'yicha filtrlanadi (barcha joylardagi qatorlar).
 */
export function StockListScreen({ navigation, route }: Props) {
  const { t } = useI18n();
  const session = useSession();
  const api = useEndpoints();
  const money = useMoney();
  const locations = useLocations();
  const [locationId, setLocationId] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [lowOnly, setLowOnly] = useState(!!route.params?.lowOnly);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanMissing, setScanMissing] = useState<string | null>(null);
  const [scanError, setScanError] = useState<unknown>(null);
  const q = useDebounced(query.trim());

  // Bosh sahifadagi "kam qoldiq" kartochkasidan ochilganda filtr yangilanadi.
  const [paramLow, setParamLow] = useState(route.params?.lowOnly);
  if (route.params?.lowOnly !== paramLow) {
    setParamLow(route.params?.lowOnly);
    if (route.params?.lowOnly !== undefined) setLowOnly(route.params.lowOnly);
  }

  const list = useCursorList(['stock', locationId, q, lowOnly], (cursor) =>
    api.stock.list({
      cursor,
      limit: 50,
      locationId: locationId === 'ALL' ? undefined : locationId,
      q: q || undefined,
      lowOnly: lowOnly || undefined,
    }),
  );
  const products = useProductsMap(list.items.map((r) => r.productId));
  const locationName = (id: string) => locations.data?.find((l) => l.id === id)?.name ?? '';
  const showCost = session.can('cost.view');

  const onScanned = async (code: string) => {
    setScanOpen(false);
    setScanMissing(null);
    setScanError(null);
    try {
      const found = await lookupBarcode(api, code);
      if (!found) {
        setScanMissing(code);
      } else if (locationId !== 'ALL') {
        navigation.navigate('ProductStock', { productId: found.product.id, locationId });
      } else {
        setLowOnly(false);
        setQuery(code);
      }
    } catch (e) {
      setScanError(e);
    }
  };

  return (
    <FlatList
      style={styles.list}
      contentContainerStyle={styles.content}
      data={list.items}
      keyExtractor={(r) => `${r.productId}:${r.locationId}`}
      ListHeaderComponent={
        <>
          {session.can('transfer.create') ? (
            <Button
              title={t('stock.transfer')}
              variant="secondary"
              onPress={() => navigation.navigate('Transfer')}
            />
          ) : null}
          <Field
            value={query}
            onChangeText={setQuery}
            placeholder={t('stock.search')}
            autoCapitalize="none"
            testID="stock-search"
          />
          <Button
            title={t('sales.scan')}
            variant="secondary"
            onPress={() => setScanOpen(true)}
            testID="stock-scan"
          />
          <BarcodeScannerModal
            visible={scanOpen}
            onClose={() => setScanOpen(false)}
            onCode={(code) => void onScanned(code)}
          />
          {scanMissing ? (
            <Banner tone="danger" text={t('stock.scanNotFound', { code: scanMissing })} />
          ) : null}
          {scanError ? <ErrorView error={scanError} /> : null}
          <Chips<string>
            value={locationId}
            onChange={setLocationId}
            options={[
              { value: 'ALL', label: t('stock.allLocations') },
              ...(locations.data ?? []).map((l) => ({ value: l.id, label: l.name })),
            ]}
          />
          <SwitchRow label={t('stock.lowOnly')} value={lowOnly} onValueChange={setLowOnly} />
          {list.error ? <ErrorView error={list.error} onRetry={() => void list.refetch()} /> : null}
          {list.isLoading ? <Loading /> : null}
        </>
      }
      ListEmptyComponent={
        !list.isLoading && !list.error ? <Empty text={t('stock.empty')} /> : undefined
      }
      onEndReached={() => list.hasNextPage && void list.fetchNextPage()}
      refreshing={list.isRefetching}
      onRefresh={() => void list.refetch()}
      renderItem={({ item }) => (
        <Card
          onPress={() =>
            navigation.navigate('ProductStock', {
              productId: item.productId,
              locationId: item.locationId,
            })
          }
        >
          <View style={styles.row}>
            <Txt variant="h2" style={styles.flex}>
              {productLabel(products.get(item.productId)) || item.productId.slice(0, 8)}
            </Txt>
            {item.isLow ? <Badge text={t('stock.low')} tone="danger" /> : null}
          </View>
          <Txt variant="small">{locationName(item.locationId)}</Txt>
          <Txt>
            {t('stock.fullPacks')}: {item.fullPacks} · {t('stock.openPackUnits')}:{' '}
            {item.openPackUnits} · {t('stock.pieces')}: {item.pieces}
          </Txt>
          <Txt variant="h2">
            {t('stock.totalUnits')}: {item.totalUnits}
          </Txt>
          {showCost && item.costValue !== undefined ? (
            <Txt variant="small">
              {t('stock.costValue')}: {money(item.costValue, 'UZS')}
            </Txt>
          ) : null}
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
  flex: { flex: 1 },
});
