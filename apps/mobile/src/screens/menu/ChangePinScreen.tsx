import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useI18n } from '../../i18n';
import { useLock } from '../../lock/lock-context';
import { PIN_LENGTH } from '../../lock/lock-state';
import type { MenuStackParams } from '../../navigation/types';
import { space } from '../../theme';
import { Banner, Txt } from '../../ui/components';
import { PinPad } from '../lock/PinPad';
import { PinSetupScreen } from '../lock/PinSetupScreen';

type Props = NativeStackScreenProps<MenuStackParams, 'ChangePin'>;

/**
 * PIN almashtirish: avval joriy PIN tekshiriladi (noto'g'ri urinishlar qulf ekranidagi bilan
 * umumiy hisoblanadi — 5 tadan keyin chiqib ketadi), so'ng yangi PIN ikki marta kiritiladi.
 */
export function ChangePinScreen({ navigation }: Props) {
  const { t } = useI18n();
  const lock = useLock();
  const [verified, setVerified] = useState(false);
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const onPin = (next: string) => {
    setPin(next);
    if (next.length !== PIN_LENGTH) return;
    setChecking(true);
    void lock.unlock(next).then((r) => {
      setChecking(false);
      setPin('');
      if (r.ok) setVerified(true);
      else if (!r.wiped) setMessage(t('lock.wrong', { remaining: r.remaining }));
    });
  };

  if (verified) return <PinSetupScreen onDone={() => navigation.goBack()} />;

  return (
    <View style={styles.body}>
      <Txt variant="title" style={styles.center}>
        {t('menu.currentPin')}
      </Txt>
      {message ? <Banner tone="danger" text={message} /> : null}
      <PinPad value={pin} onChange={onPin} disabled={checking} />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center', padding: space.xl },
  center: { textAlign: 'center' },
});
