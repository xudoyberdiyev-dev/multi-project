import type { Locale } from '@multishop/shared/api-types';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert } from 'react-native';
import { useSession } from '../../auth/session';
import { isInsecureApiUrl } from '../../config';
import { useI18n } from '../../i18n';
import { useLock } from '../../lock/lock-context';
import type { MenuStackParams } from '../../navigation/types';
import type { PushStatus } from '../../push/push';
import { useServices } from '../../services';
import {
  Banner,
  Button,
  Card,
  Chips,
  ErrorView,
  KeyValue,
  Screen,
  Section,
  SwitchRow,
  Txt,
} from '../../ui/components';

type Props = NativeStackScreenProps<MenuStackParams, 'Menu'>;

/**
 * S-80 Menyu: profil, til (lotin/kirill), bildirishnomalar (push), xavfsizlik (PIN, barmoq izi),
 * hisobotlar, chiqish.
 */
export function MenuScreen({ navigation }: Props) {
  const { t, locale } = useI18n();
  const session = useSession();
  const lock = useLock();
  const { apiUrl, push } = useServices();
  const queryClient = useQueryClient();
  const pushEnabled = useQuery({ queryKey: ['push-enabled'], queryFn: () => push.isEnabled() });
  const [pushBusy, setPushBusy] = useState(false);
  const [pushStatus, setPushStatus] = useState<PushStatus | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const me = session.me;

  const changeLocale = (next: Locale) => {
    if (next === locale) return;
    setError(null);
    setSaved(false);
    session
      .setLocale(next)
      .then(() => setSaved(true))
      .catch(setError);
  };

  const togglePush = (enabled: boolean) => {
    setPushBusy(true);
    setPushStatus(null);
    push
      .setEnabled(enabled, locale)
      .then(async (status) => {
        setPushStatus(status);
        queryClient.setQueryData(['push-enabled'], await push.isEnabled());
      })
      .catch(() => setPushStatus('error'))
      .finally(() => setPushBusy(false));
  };
  const pushProblem: Partial<Record<PushStatus, string>> = {
    denied: t('menu.pushDenied'),
    unsupported: t('menu.pushUnavailable'),
    noProjectId: t('menu.pushUnavailable'),
    error: t('menu.pushError'),
  };

  const confirmLogout = () =>
    Alert.alert(t('menu.logout'), t('menu.logoutConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('menu.logout'), style: 'destructive', onPress: () => void session.logout() },
    ]);

  return (
    <Screen>
      <Section title={t('menu.profile')}>
        <Card>
          <KeyValue label={t('menu.name')} value={me?.fullName ?? '—'} />
          <KeyValue label={t('customers.phone')} value={me?.phone ?? '—'} />
          <Txt variant="small">
            {t('menu.permissionsCount', { count: me?.permissions.length ?? 0 })}
          </Txt>
        </Card>
      </Section>

      <Section title={t('menu.language')}>
        <Chips<Locale>
          testID="menu-locale"
          value={locale}
          onChange={changeLocale}
          options={[
            { value: 'UZ_LATN', label: t('enums.locale.UZ_LATN') },
            { value: 'UZ_CYRL', label: t('enums.locale.UZ_CYRL') },
          ]}
        />
        {saved ? <Banner tone="success" text={t('menu.languageSaved')} /> : null}
        {error ? <ErrorView error={error} /> : null}
      </Section>

      {session.can('notification.view') ? (
        <Section title={t('menu.notifications')}>
          <Card>
            <SwitchRow
              label={t('menu.push')}
              value={!!pushEnabled.data}
              onValueChange={togglePush}
              disabled={pushBusy || pushEnabled.isLoading}
            />
            <Txt variant="small">{t('menu.pushHint')}</Txt>
            {pushStatus && pushProblem[pushStatus] ? (
              <Banner text={pushProblem[pushStatus]!} />
            ) : null}
          </Card>
        </Section>
      ) : null}

      <Section title={t('menu.security')}>
        <Card>
          {lock.biometricAvailable ? (
            <SwitchRow
              label={t('menu.biometric')}
              value={lock.biometricEnabled}
              onValueChange={(v) => void lock.setBiometricEnabled(v)}
            />
          ) : (
            <Txt variant="muted">{t('menu.biometricUnavailable')}</Txt>
          )}
          <Txt variant="small">{t('menu.biometricHint')}</Txt>
          <Button
            title={t('menu.changePin')}
            variant="secondary"
            onPress={() => navigation.navigate('ChangePin')}
            testID="menu-change-pin"
          />
        </Card>
      </Section>

      {session.can('report.view') ? (
        <Button
          title={t('menu.reports')}
          variant="secondary"
          onPress={() => navigation.navigate('Reports')}
          testID="menu-reports"
        />
      ) : null}

      <Txt variant="small">{t('menu.server', { url: apiUrl })}</Txt>
      {isInsecureApiUrl(apiUrl) ? <Banner text={t('auth.insecureUrl', { url: apiUrl })} /> : null}
      <Button
        title={t('menu.logout')}
        variant="danger"
        onPress={confirmLogout}
        testID="menu-logout"
      />
    </Screen>
  );
}
