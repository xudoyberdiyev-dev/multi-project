import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '../../auth/session';
import { useI18n } from '../../i18n';
import { useLock } from '../../lock/lock-context';
import { PIN_LENGTH } from '../../lock/lock-state';
import { colors, space } from '../../theme';
import { Banner, Button, Txt } from '../../ui/components';
import { PinPad } from './PinPad';

/** S-03: PIN yoki barmoq izi / Face ID bilan ochish (FR-TIZ-03). */
export function PinUnlockScreen() {
  const { t } = useI18n();
  const lock = useLock();
  const session = useSession();
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const asked = useRef(false);

  const biometric = useCallback(() => {
    void lock.unlockWithBiometrics(t('lock.biometricPrompt'), t('lock.usePin'));
  }, [lock, t]);

  // Ekran ochilganda biometrika bir marta avtomatik so'raladi.
  useEffect(() => {
    if (lock.biometricEnabled && !asked.current) {
      asked.current = true;
      biometric();
    }
  }, [lock.biometricEnabled, biometric]);

  const onPin = (next: string) => {
    setPin(next);
    if (next.length !== PIN_LENGTH) return;
    setChecking(true);
    void lock.unlock(next).then((result) => {
      setChecking(false);
      setPin('');
      if (!result.ok && !result.wiped) {
        setMessage(t('lock.wrong', { remaining: result.remaining }));
      }
    });
  };

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.body}>
        <Txt variant="title" style={styles.center}>
          {t('lock.unlockTitle')}
        </Txt>
        {session.me ? (
          <Txt variant="muted" style={styles.center}>
            {session.me.fullName}
          </Txt>
        ) : null}
        {message ? <Banner text={message} tone="danger" /> : null}
        <PinPad value={pin} onChange={onPin} disabled={checking} />
        {lock.biometricEnabled ? (
          <Button
            title={t('lock.biometricButton')}
            variant="secondary"
            onPress={biometric}
            testID="unlock-biometric"
          />
        ) : null}
        <Button title={t('lock.forgot')} variant="ghost" onPress={() => void session.logout()} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1, justifyContent: 'center', padding: space.xl },
  center: { textAlign: 'center' },
});
