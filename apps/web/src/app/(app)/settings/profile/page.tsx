'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorBox, SuccessBox } from '@/components/common';
import { Button, Card, Field, Input, PageHeader, Select } from '@/components/ui';
import { meApi } from '@/lib/api/endpoints';
import type { Locale } from '@multishop/shared/api-types';
import { useAuth } from '@/lib/auth/auth';
import { useI18n } from '@/lib/i18n';
import { qk } from '@/lib/queries';

const LOCALES: Locale[] = ['UZ_LATN', 'UZ_CYRL'];

/** S-83 Profil: ism, interfeys tili (lotin/kirill, FR-TIZ-08), parolni o'zgartirish. */
export default function ProfilePage() {
  const { t, setLocale } = useI18n();
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const [fullName, setFullName] = useState(me?.fullName ?? '');
  const [locale, setLoc] = useState<Locale>(me?.locale ?? 'UZ_LATN');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const updated = await meApi.update({ fullName: fullName.trim(), locale });
      queryClient.setQueryData(qk.me, updated);
      setLocale(updated.locale);
      setSaved(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <PageHeader title={t('settings.profileTitle')} subtitle={me?.phone} />
      <Card>
        <div className="flex flex-col gap-3">
          <Field label={t('settings.fullName')}>
            {(id) => (
              <Input id={id} value={fullName} onChange={(e) => setFullName(e.target.value)} />
            )}
          </Field>
          <Field label={t('settings.language')}>
            {(id) => (
              <Select id={id} value={locale} onChange={(e) => setLoc(e.target.value as Locale)}>
                {LOCALES.map((l) => (
                  <option key={l} value={l}>
                    {t(`enums.locale.${l}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {error ? <ErrorBox error={error} /> : null}
          {saved ? <SuccessBox>{t('common.saved')}</SuccessBox> : null}
          <div>
            <Button onClick={() => void save()} disabled={busy || !fullName.trim()}>
              {busy ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        </div>
      </Card>
      <PasswordCard />
    </div>
  );
}

function PasswordCard() {
  const { t } = useI18n();
  const [oldPassword, setOld] = useState('');
  const [newPassword, setNew] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const tooShort = newPassword.length > 0 && newPassword.length < 8;
  const differ = repeat.length > 0 && repeat !== newPassword;
  const valid = oldPassword.length > 0 && newPassword.length >= 8 && repeat === newPassword;
  return (
    <Card title={t('settings.changePassword')}>
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid) return;
          setBusy(true);
          setError(null);
          setDone(false);
          try {
            await meApi.changePassword(oldPassword, newPassword);
            setOld('');
            setNew('');
            setRepeat('');
            setDone(true);
          } catch (err) {
            setError(err);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label={t('settings.oldPassword')}>
          {(id) => (
            <Input
              id={id}
              type="password"
              autoComplete="current-password"
              value={oldPassword}
              onChange={(e) => setOld(e.target.value)}
            />
          )}
        </Field>
        <Field label={t('auth.newPassword')} error={tooShort ? t('auth.passwordMin') : null}>
          {(id) => (
            <Input
              id={id}
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNew(e.target.value)}
            />
          )}
        </Field>
        <Field label={t('auth.repeatPassword')} error={differ ? t('auth.passwordsDiffer') : null}>
          {(id) => (
            <Input
              id={id}
              type="password"
              autoComplete="new-password"
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
            />
          )}
        </Field>
        {error ? <ErrorBox error={error} /> : null}
        {done ? <SuccessBox>{t('settings.passwordChanged')}</SuccessBox> : null}
        <div>
          <Button type="submit" disabled={!valid || busy}>
            {busy ? t('common.saving') : t('settings.changePassword')}
          </Button>
        </div>
      </form>
    </Card>
  );
}
