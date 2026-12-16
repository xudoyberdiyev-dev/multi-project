import { zodResolver } from '@hookform/resolvers/zod';
import { ApiProblem, isApiProblem } from '@multishop/shared/problem';
import { Controller, useForm } from 'react-hook-form';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';
import { normalizePhone, PHONE_PATTERN } from '../../auth/phone';
import { useSession } from '../../auth/session';
import { isInsecureApiUrl } from '../../config';
import { useI18n } from '../../i18n';
import { useServices } from '../../services';
import { colors, space } from '../../theme';
import { Banner, Button, Chips, ErrorView, Field, Txt } from '../../ui/components';
import { useState } from 'react';
import type { Locale } from '@multishop/shared/api-types';

/** S-01 Kirish: telefon + parol (FR-TIZ-01). */
export function LoginScreen() {
  const { t, locale, setLocale } = useI18n();
  const session = useSession();
  const { apiUrl } = useServices();
  const [error, setError] = useState<unknown>(null);

  const schema = z.object({
    phone: z
      .string()
      .transform(normalizePhone)
      .refine((v) => PHONE_PATTERN.test(v), t('auth.phoneInvalid')),
    password: z.string().min(1, t('auth.passwordRequired')),
  });
  type Form = z.input<typeof schema>;
  const form = useForm<Form, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { phone: '+998', password: '' },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await session.login(values.phone, values.password);
    } catch (e) {
      // Noto'g'ri telefon/parol — 401; aniqroq matn (errors.loginFailed).
      setError(
        isApiProblem(e) && e.status === 401
          ? new ApiProblem({ status: 401, code: 'loginFailed' })
          : e,
      );
    }
  });

  const insecure = !__DEV__ && isInsecureApiUrl(apiUrl);

  return (
    <SafeAreaView style={styles.root}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.body}>
          <Txt variant="title">{t('app.name')}</Txt>
          <Txt variant="h2" style={styles.subtitle}>
            {t('auth.title')}
          </Txt>
          <Chips<Locale>
            value={locale}
            onChange={setLocale}
            options={[
              { value: 'UZ_LATN', label: t('enums.locale.UZ_LATN') },
              { value: 'UZ_CYRL', label: t('enums.locale.UZ_CYRL') },
            ]}
          />
          {session.reason === 'expired' ? <Banner text={t('auth.expired')} /> : null}
          {session.reason === 'pinWiped' ? <Banner text={t('lock.wiped')} tone="danger" /> : null}
          {insecure ? <Banner text={t('auth.insecureUrl', { url: apiUrl })} tone="danger" /> : null}
          <Controller
            control={form.control}
            name="phone"
            render={({ field, fieldState }) => (
              <Field
                label={t('auth.phone')}
                placeholder={t('auth.phonePlaceholder')}
                keyboardType="phone-pad"
                autoCapitalize="none"
                value={field.value}
                onChangeText={field.onChange}
                error={fieldState.error?.message}
                testID="login-phone"
              />
            )}
          />
          <Controller
            control={form.control}
            name="password"
            render={({ field, fieldState }) => (
              <Field
                label={t('auth.password')}
                secureTextEntry
                autoCapitalize="none"
                value={field.value}
                onChangeText={field.onChange}
                onSubmitEditing={() => void onSubmit()}
                error={fieldState.error?.message}
                testID="login-password"
              />
            )}
          />
          {error ? <ErrorView error={error} /> : null}
          <Button
            title={t('auth.submit')}
            onPress={() => void onSubmit()}
            loading={form.formState.isSubmitting}
            testID="login-submit"
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  body: { flex: 1, justifyContent: 'center', padding: space.xl },
  subtitle: { marginBottom: space.lg },
});
