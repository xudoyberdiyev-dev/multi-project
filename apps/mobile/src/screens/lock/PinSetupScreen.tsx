import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '../../auth/session';
import { useI18n } from '../../i18n';
import { useLock } from '../../lock/lock-context';
import { checkNewPin, PIN_LENGTH } from '../../lock/lock-state';
import { colors, space } from '../../theme';
import { Banner, Button, SwitchRow, Txt } from '../../ui/components';
import { PinPad } from './PinPad';

/** S-03 / S-83: PIN o'rnatish (ikki marta kiritiladi), keyin barmoq izi taklifi. */
export function PinSetupScreen({ onDone }: { onDone?: () => void } = {}) {
  const { t } = useI18n();
  const lock = useLock();
  const session = useSession();
  const [first, setFirst] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [useBiometric, setUseBiometric] = useState(true);
  const [saving, setSaving] = useState(false);

  const onPin = (next: string) => {
    if (saving) return;
    setPin(next);
    if (next.length !== PIN_LENGTH) return;
    if (first === null) {
      if (checkNewPin(next) === 'WEAK') {
        setMessage(t('lock.weak'));
        setPin('');
        return;
      }
      setFirst(next);
      setPin('');
      setMessage(null);
      return;
    }
    if (next !== first) {
      setMessage(t('lock.mismatch'));
      setFirst(null);
      setPin('');
      return;
    }
    setSaving(true);
    void (async () => {
      if (lock.biometricAvailable) await lock.setBiometricEnabled(useBiometric);
      await lock.setupPin(next);
      onDone?.();
    })();
  };

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.body}>
        <Txt variant="title" style={styles.center}>
          {first === null ? t('lock.setupTitle') : t('lock.confirmTitle')}
        </Txt>
        <Txt variant="muted" style={styles.center}>
          {t('lock.setupHint')}
        </Txt>
        {message ? <Banner text={message} tone="danger" /> : null}
        <PinPad value={pin} onChange={onPin} disabled={saving} />
        {lock.biometricAvailable ? (
          <SwitchRow
            label={t('lock.biometricOffer')}
            value={useBiometric}
            onValueChange={setUseBiometric}
          />
        ) : null}
        {onDone ? null : (
          <Button title={t('auth.logout')} variant="ghost" onPress={() => void session.logout()} />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1, justifyContent: 'center', padding: space.xl },
  center: { textAlign: 'center' },
});
