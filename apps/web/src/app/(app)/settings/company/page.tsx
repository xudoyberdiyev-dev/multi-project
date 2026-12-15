'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorBox, SuccessBox } from '@/components/common';
import { Button, Card, Field, Input, PageHeader, Spinner, Textarea } from '@/components/ui';
import { settingsApi } from '@/lib/api/endpoints';
import { signedFileUrl } from '@/lib/api/files';
import type { Company } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { PHONE_RE } from '../../customers/customer-form';

/** S-80 Kompaniya: nom, telefon, manzil, logotip (chekda ko'rinadi). */
export default function CompanyPage() {
  const { t } = useI18n();
  const company = useQuery({ queryKey: ['company'], queryFn: settingsApi.company });
  return (
    <div className="max-w-3xl">
      <PageHeader title={t('settings.companyTitle')} subtitle={t('settings.receiptHint')} />
      {company.isLoading ? <Spinner label={t('common.loading')} /> : null}
      {company.error ? (
        <ErrorBox error={company.error} onRetry={() => void company.refetch()} />
      ) : null}
      {company.data ? (
        <div className="flex flex-col gap-4">
          <CompanyForm key={company.data.id} company={company.data} />
          <LogoCard company={company.data} />
        </div>
      ) : null}
    </div>
  );
}

function CompanyForm({ company }: { company: Company }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [name, setName] = useState(company.name);
  const [phone, setPhone] = useState(company.phone ?? '');
  const [address, setAddress] = useState(company.address ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const phoneError = phone.trim() && !PHONE_RE.test(phone.trim()) ? t('common.invalidPhone') : null;
  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const c = await settingsApi.updateCompany({
        name: name.trim(),
        phone: phone.trim() || null,
        address: address.trim() || null,
      });
      queryClient.setQueryData(['company'], c);
      setSaved(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('settings.companyName')} error={name.trim() ? null : t('common.required')}>
          {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label={t('common.phone')} error={phoneError}>
          {(id) => (
            <Input id={id} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          )}
        </Field>
        <Field label={t('settings.address')} className="sm:col-span-2">
          {(id) => (
            <Textarea
              id={id}
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          )}
        </Field>
        <div className="flex flex-col gap-2 sm:col-span-2">
          {error ? <ErrorBox error={error} /> : null}
          {saved ? <SuccessBox>{t('common.saved')}</SuccessBox> : null}
          <div>
            <Button onClick={() => void save()} disabled={busy || !name.trim() || !!phoneError}>
              {busy ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

function LogoCard({ company }: { company: Company }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  return (
    <Card title={t('settings.logo')}>
      <div className="flex flex-col gap-3">
        {signedFileUrl(company.logoUrl) ? (
          // eslint-disable-next-line @next/next/no-img-element -- imzolangan vaqtinchalik havola, optimizatsiya kerak emas
          <img
            src={signedFileUrl(company.logoUrl)!}
            alt={t('settings.logo')}
            className="h-16 w-auto object-contain"
          />
        ) : null}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setDone(false);
          }}
        />
        {error ? <ErrorBox error={error} /> : null}
        {done ? <SuccessBox>{t('settings.logoUploaded')}</SuccessBox> : null}
        <div>
          <Button
            variant="secondary"
            disabled={!file || busy}
            onClick={async () => {
              if (!file) return;
              setBusy(true);
              setError(null);
              try {
                const c = await settingsApi.uploadLogo(file);
                queryClient.setQueryData(['company'], c);
                setDone(true);
              } catch (e) {
                setError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('settings.uploadLogo')}
          </Button>
        </div>
      </div>
    </Card>
  );
}
