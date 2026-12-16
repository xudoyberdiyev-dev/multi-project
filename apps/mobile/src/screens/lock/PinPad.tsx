import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '../../i18n';
import { PIN_LENGTH } from '../../lock/lock-state';
import { colors, space } from '../../theme';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

/** Raqamli klaviatura va kiritilgan raqamlar soni (nuqtalar). PIN ekranda ko'rinmaydi. */
export function PinPad({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const press = (key: string) => {
    if (disabled) return;
    if (key === 'del') onChange(value.slice(0, -1));
    else if (key && value.length < PIN_LENGTH) onChange(value + key);
  };
  return (
    <View>
      <View style={styles.dots} accessibilityLabel={`${value.length}/${PIN_LENGTH}`}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <View key={i} style={[styles.dot, i < value.length && styles.dotFilled]} />
        ))}
      </View>
      <View style={styles.grid}>
        {KEYS.map((key, i) =>
          key ? (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={
                key === 'del' ? t('lock.deleteDigit') : t('lock.digit', { digit: key })
              }
              onPress={() => press(key)}
              style={({ pressed }) => [styles.key, pressed && styles.pressed]}
              testID={`pin-key-${key}`}
            >
              <Text style={styles.keyText}>{key === 'del' ? '⌫' : key}</Text>
            </Pressable>
          ) : (
            <View key={`blank-${i}`} style={styles.key} />
          ),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', justifyContent: 'center', gap: space.lg, marginVertical: space.xl },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: colors.primary },
  dotFilled: { backgroundColor: colors.primary },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    maxWidth: 300,
    alignSelf: 'center',
  },
  key: { width: 88, height: 64, alignItems: 'center', justifyContent: 'center', margin: space.xs },
  keyText: { fontSize: 28, color: colors.text },
  pressed: { backgroundColor: colors.border, borderRadius: 32 },
});
