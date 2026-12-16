import type { LineMode, Product, SizeQuantity } from '@multishop/shared/api-types';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { CartItem } from '@multishop/shared/sale/cart';
import { useI18n } from '../../i18n';
import { productLabel } from '../../queries';
import { activeSizes, modesFor, selectionToItem } from '../../sale/cart-ops';
import { space } from '../../theme';
import { Button, Card, Chips, Stepper, Txt } from '../../ui/components';

/** S-23 Tovar qo'shish: usul (butun/yarim qadoq, juft, dona), o'lcham, miqdor. */
export function AddItemPanel({
  product,
  onAdd,
  onClose,
}: {
  product: Product;
  onAdd: (item: CartItem) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const modes = modesFor(product.unitKind);
  const sizes = activeSizes(product);
  const [mode, setMode] = useState<LineMode>(modes[0]!);
  const [size, setSize] = useState(sizes.length === 1 ? sizes[0]! : '');
  const [quantity, setQuantity] = useState(1);
  const [half, setHalf] = useState<SizeQuantity[]>(sizes.map((s) => ({ size: s, quantity: 0 })));

  const item = selectionToItem(product, { mode, quantity, size, sizes: half });
  const needsSize = mode === 'UNIT' || (mode === 'PIECE' && sizes.length > 0);

  return (
    <Card testID="add-item-panel">
      <Txt variant="h2">{productLabel(product)}</Txt>
      <Txt variant="small" style={styles.gap}>
        {t('sales.mode')}
      </Txt>
      <Chips<LineMode>
        value={mode}
        onChange={setMode}
        options={modes.map((m) => ({ value: m, label: t(`enums.lineMode.${m}`) }))}
      />
      {mode === 'HALF_PACK' ? (
        <View>
          <Txt variant="small">{t('sales.halfPackSizes')}</Txt>
          {half.map((h, i) => (
            <View key={h.size} style={styles.row}>
              <Txt>{h.size}</Txt>
              <Stepper
                label={h.size}
                value={h.quantity}
                onChange={(v) => setHalf(half.map((x, j) => (j === i ? { ...x, quantity: v } : x)))}
              />
            </View>
          ))}
        </View>
      ) : (
        <>
          {needsSize ? (
            <>
              <Txt variant="small">{t('sales.chooseSize')}</Txt>
              <Chips<string>
                value={size || null}
                onChange={setSize}
                options={sizes.map((s) => ({ value: s, label: s }))}
              />
            </>
          ) : null}
          <View style={styles.row}>
            <Txt>{t('common.quantity')}</Txt>
            <Stepper label={t('common.quantity')} value={quantity} onChange={setQuantity} min={1} />
          </View>
        </>
      )}
      <Button
        title={t('sales.addToCart')}
        disabled={!item}
        onPress={() => item && onAdd(item)}
        testID="add-to-cart"
      />
      <Button title={t('common.close')} variant="ghost" onPress={onClose} />
    </Card>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: space.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space.xs,
  },
});
