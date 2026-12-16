'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ErrorBox } from '@/components/common';
import { Alert, Button, Field, Input } from '@/components/ui';
import { authApi } from '@/lib/api/endpoints';
import { useI18n } from '@/lib/i18n';

const PHONE = /^\+[1-9]\d{7,14}$/;

/** S-02: parolni SMS kod bilan tiklash (POST /auth/password-reset/request, /confirm). */
export default function PasswordResetPage() {
  const { t } = useI18n();
  const [phone, setPhone] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const phoneSchema = z.object({ phone: z.string().trim().regex(PHONE, t('common.invalidPhone')) });
  const phoneForm = useForm<z.infer<typeof phoneSchema>>({
    resolver: zodResolver(phoneSchema),
    defaultValues: { phone: '+998' },
  });

  const confirmSchema = z
    .object({
      code: z.string().regex(/^\d{6}$/, t('auth.codeFormat')),
      newPassword: z.string().min(8, t('auth.passwordMin')).max(72),
      repeat: z.string(),
    })
    .refine((v) => v.newPassword === v.repeat, {
      path: ['repeat'],
      message: t('auth.passwordsDiffer'),
    });
  const confirmForm = useForm<z.infer<typeof confirmSchema>>({
    resolver: zodResolver(confirmSchema),
    defaultValues: { code: '', newPassword: '', repeat: '' },
  });

  const request = phoneForm.handleSubmit(async ({ phone: p }) => {
    setError(null);
    try {
      await authApi.resetRequest(p);
      setPhone(p);
    } catch (e) {
      setError(e);
    }
  });

  const confirm = confirmForm.handleSubmit(async (v) => {
    if (!phone) return;
    setError(null);
    try {
      await authApi.resetConfirm(phone, v.code, v.newPassword);
      setDone(true);
    } catch (e) {
      setError(e);
    }
  });

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold">{t('auth.resetTitle')}</h1>
      {done ? (
        <>
          <Alert tone="green">{t('auth.resetDone')}</Alert>
          <Link className="text-indigo-600 hover:underline" href="/login">
            {t('auth.toLogin')}
          </Link>
        </>
      ) : phone === null ? (
        <form onSubmit={request} className="flex flex-col gap-4" noValidate>
          <p className="text-sm text-slate-600">{t('auth.resetHint')}</p>
          <Field label={t('auth.phone')} error={phoneForm.formState.errors.phone?.message}>
            {(id) => <Input id={id} type="tel" {...phoneForm.register('phone')} />}
          </Field>
          {error ? <ErrorBox error={error} /> : null}
          <Button type="submit" disabled={phoneForm.formState.isSubmitting}>
            {t('auth.sendCode')}
          </Button>
        </form>
      ) : (
        <form onSubmit={confirm} className="flex flex-col gap-4" noValidate>
          <Alert tone="indigo">{t('auth.codeSent')}</Alert>
          <Field label={t('auth.code')} error={confirmForm.formState.errors.code?.message}>
            {(id) => (
              <Input
                id={id}
                inputMode="numeric"
                autoComplete="one-time-code"
                {...confirmForm.register('code')}
              />
            )}
          </Field>
          <Field
            label={t('auth.newPassword')}
            error={confirmForm.formState.errors.newPassword?.message}
          >
            {(id) => (
              <Input
                id={id}
                type="password"
                autoComplete="new-password"
                {...confirmForm.register('newPassword')}
              />
            )}
          </Field>
          <Field
            label={t('auth.repeatPassword')}
            error={confirmForm.formState.errors.repeat?.message}
          >
            {(id) => (
              <Input
                id={id}
                type="password"
                autoComplete="new-password"
                {...confirmForm.register('repeat')}
              />
            )}
          </Field>
          {error ? <ErrorBox error={error} /> : null}
          <Button type="submit" disabled={confirmForm.formState.isSubmitting}>
            {t('common.save')}
          </Button>
        </form>
      )}
      {!done ? (
        <Link className="text-sm text-indigo-600 hover:underline" href="/login">
          {t('auth.toLogin')}
        </Link>
      ) : null}
    </div>
  );
}
