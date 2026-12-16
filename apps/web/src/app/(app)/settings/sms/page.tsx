'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorBox, SuccessBox } from '@/components/common';
import { Alert, Button, Card, Field, PageHeader, Spinner, Textarea } from '@/components/ui';
import { settingsApi } from '@/lib/api/endpoints';
import type { SmsTemplate } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';

const DEFAULT_VARS = ['{name}', '{debt}', '{currency}', '{dueDate}', '{company}'];
const SAMPLE: Record<string, string> = {
  '{name}': 'Alisher',
  '{debt}': '1 250 000',
  '{currency}': "so'm",
  '{dueDate}': '20.12.2026',
  '{company}': 'Multi shop',
};

/** Shablon namunasi: o'zgaruvchilar namunaviy qiymatlar bilan almashtiriladi. */
function renderSample(text: string): string {
  return text.replace(/\{[a-zA-Z]+\}/g, (m) => SAMPLE[m] ?? m);
}

/** S-82 Qarz eslatmasi SMS shabloni. */
export default function SmsTemplatePage() {
  const { t } = useI18n();
  const tpl = useQuery({ queryKey: ['sms-template'], queryFn: settingsApi.smsTemplate });
  return (
    <div className="max-w-3xl">
      <PageHeader title={t('settings.smsTitle')} />
      {tpl.isLoading ? <Spinner label={t('common.loading')} /> : null}
      {tpl.error ? <ErrorBox error={tpl.error} onRetry={() => void tpl.refetch()} /> : null}
      {tpl.data ? <TemplateForm template={tpl.data} /> : null}
    </div>
  );
}

function TemplateForm({ template }: { template: SmsTemplate }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [text, setText] = useState(template.text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  // API o'zgaruvchilarni qavssiz beradi (`name`) — matnda `{name}` ko'rinishida.
  const vars = template.variables.length
    ? template.variables.map((v) => (v.startsWith('{') ? v : `{${v}}`))
    : DEFAULT_VARS;
  return (
    <Card>
      <div className="flex flex-col gap-3">
        {template.provider === 'log' ? (
          <Alert tone="amber">{t('settings.smsProviderLog')}</Alert>
        ) : null}
        {template.isDefault ? (
          <p className="text-xs text-slate-500">{t('settings.smsIsDefault')}</p>
        ) : null}
        <Field
          label={t('settings.smsText')}
          hint={t('settings.smsVariables', { vars: vars.join(', ') })}
        >
          {(id) => (
            <Textarea
              id={id}
              rows={5}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setSaved(false);
              }}
            />
          )}
        </Field>
        <div className="flex flex-wrap gap-1">
          {vars.map((v) => (
            <Button key={v} size="sm" variant="ghost" onClick={() => setText(`${text}${v}`)}>
              {v}
            </Button>
          ))}
        </div>
        <div>
          <p className="text-xs font-medium text-slate-600">{t('settings.smsPreview')}</p>
          <p className="mt-1 whitespace-pre-line rounded bg-slate-50 p-3 text-sm">
            {renderSample(text)}
          </p>
          <p className="mt-1 text-xs text-slate-500">{text.length} / 160</p>
        </div>
        {error ? <ErrorBox error={error} /> : null}
        {saved ? <SuccessBox>{t('common.saved')}</SuccessBox> : null}
        <div>
          <Button
            disabled={busy || !text.trim()}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                const saved = await settingsApi.saveSmsTemplate(text);
                queryClient.setQueryData(['sms-template'], saved);
                setSaved(true);
              } catch (e) {
                setError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? t('common.saving') : t('common.save')}
          </Button>
        </div>
      </div>
    </Card>
  );
}
