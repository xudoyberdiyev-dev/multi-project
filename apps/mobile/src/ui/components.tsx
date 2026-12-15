import type { Currency } from '@multishop/shared/api-types';
import { formatMoney } from '@multishop/shared/money';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useI18n } from '../i18n';
import { colors, radius, space } from '../theme';
import { useProblemText } from './hooks';

export function Screen({
  children,
  scroll = true,
  refreshing,
  onRefresh,
  style,
}: {
  children: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  if (!scroll) return <View style={[styles.screen, styles.pad, style]}>{children}</View>;
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.pad, style]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={!!refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

type TxtVariant = 'title' | 'h2' | 'body' | 'muted' | 'small' | 'error' | 'big';

export function Txt({
  children,
  variant = 'body',
  style,
  numberOfLines,
  testID,
}: {
  children: ReactNode;
  variant?: TxtVariant;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  testID?: string;
}) {
  return (
    <Text style={[styles[variant], style]} numberOfLines={numberOfLines} testID={testID}>
      {children}
    </Text>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  testID,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      onPress={off ? undefined : onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        styles[`btn_${variant}`],
        off && styles.disabled,
        pressed && !off && styles.pressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? colors.primaryText : colors.primary} />
      ) : (
        <Text style={[styles.buttonText, styles[`btnText_${variant}`]]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Field({
  label,
  error,
  style,
  ...input
}: {
  label?: string;
  error?: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  onSubmitEditing?: () => void;
  testID?: string;
  editable?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.field, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput
        {...input}
        accessibilityLabel={label ?? input.placeholder}
        placeholderTextColor={colors.muted}
        style={[styles.input, error ? styles.inputError : null]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

export function Card({
  children,
  onPress,
  style,
  testID,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}
        style={({ pressed }) => [styles.card, pressed && styles.pressed, style]}
      >
        {children}
      </Pressable>
    );
  }
  return (
    <View style={[styles.card, style]} testID={testID}>
      {children}
    </View>
  );
}

export function KeyValue({
  label,
  value,
  tone,
}: {
  label: string;
  value: ReactNode;
  tone?: 'danger' | 'success' | 'muted';
}) {
  return (
    <View style={styles.kv}>
      <Text style={styles.kvLabel}>{label}</Text>
      <Text style={[styles.kvValue, tone ? styles[`tone_${tone}`] : null]}>{value}</Text>
    </View>
  );
}

export function Chips<T extends string>({
  options,
  value,
  onChange,
  testID,
}: {
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
  testID?: string;
}) {
  return (
    <View style={styles.chips} testID={testID}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[styles.chip, active && styles.chipActive]}
          >
            <Text style={[styles.chipText, active && styles.chipTextActive]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Badge({
  text,
  tone = 'muted',
}: {
  text: string;
  tone?: 'danger' | 'warning' | 'success' | 'muted';
}) {
  return (
    <View style={[styles.badge, styles[`badge_${tone}`]]}>
      <Text style={[styles.badgeText, styles[`badgeText_${tone}`]]}>{text}</Text>
    </View>
  );
}

export function Banner({
  text,
  tone = 'warning',
}: {
  text: string;
  tone?: 'danger' | 'warning' | 'success';
}) {
  return (
    <View style={[styles.banner, styles[`badge_${tone}`]]} accessibilityRole="alert">
      <Text style={styles[`badgeText_${tone}`]}>{text}</Text>
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <View style={styles.center} accessibilityLabel={label ?? t('common.loading')}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

export function ErrorView({
  error,
  onRetry,
  describeProduct,
}: {
  error: unknown;
  onRetry?: () => void;
  describeProduct?: (productId: string) => string | undefined;
}) {
  const { t } = useI18n();
  const describe = useProblemText();
  const { message, details } = describe(error, describeProduct);
  return (
    <View style={[styles.banner, styles.badge_danger]} accessibilityRole="alert">
      <Text style={styles.badgeText_danger}>{message}</Text>
      {details.map((d) => (
        <Text key={d} style={[styles.small, styles.badgeText_danger]}>
          {d}
        </Text>
      ))}
      {onRetry ? (
        <Button
          title={t('common.retry')}
          variant="secondary"
          onPress={onRetry}
          style={{ marginTop: space.sm }}
        />
      ) : null}
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <View style={styles.center}>
      <Text style={styles.muted}>{text}</Text>
    </View>
  );
}

export function SwitchRow({
  label,
  value,
  onValueChange,
  disabled,
}: {
  label: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.kv}>
      <Text style={[styles.body, { flex: 1 }]}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ true: colors.primary, false: colors.border }}
      />
    </View>
  );
}

export function Stepper({
  value,
  onChange,
  min = 0,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  label?: string;
}) {
  return (
    <View style={styles.stepper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label ?? ''} −`}
        onPress={() => onChange(Math.max(min, value - 1))}
        style={styles.stepBtn}
      >
        <Text style={styles.stepText}>−</Text>
      </Pressable>
      <Text style={styles.stepValue}>{value}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label ?? ''} +`}
        onPress={() => onChange(value + 1)}
        style={styles.stepBtn}
      >
        <Text style={styles.stepText}>+</Text>
      </Pressable>
    </View>
  );
}

/** Pul: "144 000 so'm" / "$1 250.50" (ADR-015, shared/money). */
export function useMoney() {
  const { t } = useI18n();
  return (value: string | null | undefined, currency: Currency) =>
    formatMoney(value, currency, { UZS: t('enums.currency.UZS'), USD: t('enums.currency.USD') });
}

export function Section({
  title,
  children,
  right,
}: {
  title: string;
  children: ReactNode;
  right?: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text style={styles.h2}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  pad: { padding: space.lg, paddingBottom: space.xl * 2 },
  center: { padding: space.xl, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, marginBottom: space.md },
  big: { fontSize: 20, fontWeight: '700', color: colors.text },
  h2: { fontSize: 16, fontWeight: '600', color: colors.text },
  body: { fontSize: 15, color: colors.text },
  muted: { fontSize: 14, color: colors.muted },
  small: { fontSize: 12, color: colors.muted },
  error: { fontSize: 13, color: colors.danger, marginTop: space.xs },
  button: {
    minHeight: 46,
    borderRadius: radius,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: space.xs,
  },
  btn_primary: { backgroundColor: colors.primary },
  btn_secondary: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  btn_danger: { backgroundColor: colors.dangerBg },
  btn_ghost: { backgroundColor: 'transparent' },
  buttonText: { fontSize: 15, fontWeight: '600' },
  btnText_primary: { color: colors.primaryText },
  btnText_secondary: { color: colors.text },
  btnText_danger: { color: colors.danger },
  btnText_ghost: { color: colors.primary },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
  field: { marginBottom: space.md },
  label: { fontSize: 13, color: colors.muted, marginBottom: space.xs },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    paddingHorizontal: space.md,
    backgroundColor: colors.card,
    fontSize: 16,
    color: colors.text,
  },
  inputError: { borderColor: colors.danger },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius,
    padding: space.lg,
    marginBottom: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  kv: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: space.xs,
    gap: space.md,
  },
  kvLabel: { fontSize: 14, color: colors.muted, flexShrink: 1 },
  kvValue: { fontSize: 15, color: colors.text, fontWeight: '600', textAlign: 'right' },
  tone_danger: { color: colors.danger },
  tone_success: { color: colors.success },
  tone_muted: { color: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: 14 },
  chipTextActive: { color: colors.primaryText, fontWeight: '600' },
  badge: {
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  badge_danger: { backgroundColor: colors.dangerBg },
  badge_warning: { backgroundColor: colors.warningBg },
  badge_success: { backgroundColor: colors.successBg },
  badge_muted: { backgroundColor: colors.border },
  badgeText: { fontSize: 12, fontWeight: '600' },
  badgeText_danger: { color: colors.danger },
  badgeText_warning: { color: colors.warning },
  badgeText_success: { color: colors.success },
  badgeText_muted: { color: colors.muted },
  banner: { padding: space.md, borderRadius: radius, marginBottom: space.md },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  stepText: { fontSize: 18, color: colors.text },
  stepValue: { minWidth: 28, textAlign: 'center', fontSize: 16, fontWeight: '600' },
  section: { marginBottom: space.lg },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: space.sm,
  },
});
