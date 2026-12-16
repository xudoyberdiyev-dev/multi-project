'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ErrorBox } from '@/components/common';
import { Alert, Button, Field, Input } from '@/components/ui';
import { authApi } from '@/lib/api/endpoints';
import { ApiProblem, isApiProblem } from '@multishop/shared/problem';
import { safeNext } from '@/lib/auth/next-path';
import { useI18n } from '@/lib/i18n';
import { LocaleSwitch } from '../locale-switch';

const PHONE = /^\+[1-9]\d{7,14}$/;

function LoginForm() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const schema = z.object({
    phone: z.string().trim().regex(PHONE, t('common.invalidPhone')),
    password: z.string().min(1, t('common.required')),
  });
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { phone: '+998', password: '' },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await authApi.login(values.phone, values.password);
      queryClient.clear();
      router.replace(safeNext(params.get('next')));
    } catch (e) {
      // Noto'g'ri telefon/parol — 401; aniqroq matn ko'rsatamiz.
      setError(
        isApiProblem(e) && e.status === 401
          ? new ApiProblem({ status: 401, code: 'loginFailed' })
          : e,
      );
    }
  });

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <div>
        <h1 className="text-lg font-semibold">{t('auth.loginTitle')}</h1>
        <p className="text-sm text-slate-500">
          {t('app.name')} — {t('app.tagline')}
        </p>
      </div>
      {params.get('expired') ? <Alert tone="amber">{t('auth.sessionExpired')}</Alert> : null}
      <Field label={t('auth.phone')} error={form.formState.errors.phone?.message}>
        {(id) => (
          <Input
            id={id}
            type="tel"
            autoComplete="username"
            placeholder={t('auth.phonePlaceholder')}
            {...form.register('phone')}
          />
        )}
      </Field>
      <Field label={t('auth.password')} error={form.formState.errors.password?.message}>
        {(id) => (
          <Input
            id={id}
            type="password"
            autoComplete="current-password"
            {...form.register('password')}
          />
        )}
      </Field>
      {error ? <ErrorBox error={error} /> : null}
      <Button type="submit" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? t('common.submitting') : t('auth.login')}
      </Button>
      <div className="flex items-center justify-between text-sm">
        <Link className="text-indigo-600 hover:underline" href="/password-reset">
          {t('auth.forgot')}
        </Link>
        <LocaleSwitch />
      </div>
    </form>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
