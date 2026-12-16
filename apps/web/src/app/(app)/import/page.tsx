'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/confirm';
import { DocLink, ErrorBox, SuccessBox } from '@/components/common';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  PageHeader,
  Spinner,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { DataTable, useCursorList } from '@/components/list';
import { importsApi } from '@/lib/api/endpoints';
import type {
  Currency,
  ImportJob,
  ImportSection,
  ImportTemplateFormat,
} from '@multishop/shared/api-types';
import { formatMoney } from '@multishop/shared/money';
import { formatDateTime } from '@multishop/shared/format';
import { useI18n } from '@/lib/i18n';
import { useDocumentSubmit } from '@/lib/use-submit';

const SECTIONS: ImportSection[] = ['stock', 'customers', 'suppliers'];

/** Shablonni yuklab olish (GET /imports/template): blob → fayl. */
async function downloadTemplate(format: ImportTemplateFormat, section?: ImportSection) {
  const blob = await importsApi.template(format, section);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download =
    format === 'xlsx' ? 'multishop-import.xlsx' : `multishop-import-${section ?? 'stock'}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * S-90 Boshlang'ich qoldiq importi: shablon → yuklash (darhol tekshiriladi: VALIDATED yoki FAILED) →
 * natija → qo'llash → (kerak bo'lsa) bekor qilish. Oldingi importlar ro'yxati (GET /imports).
 */
export default function ImportPage() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [jobId, setJobId] = useState('');
  const [templateError, setTemplateError] = useState<unknown>(null);
  const jobs = useCursorList(['imports'], (cursor) => importsApi.list({ cursor, limit: 20 }));
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<unknown>(null);
  const [confirm, setConfirm] = useState<'apply' | 'rollback' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const job = useQuery({
    queryKey: ['import', jobId],
    queryFn: () => importsApi.get(jobId),
    enabled: !!jobId,
  });
  const apply = useDocumentSubmit(
    (jid: string, key: string) => importsApi.apply(jid, key),
    (j) => {
      queryClient.setQueryData(['import', j.id], j);
      void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'import' });
      setConfirm(null);
      setNotice(t('import.applied'));
    },
  );
  const rollback = useDocumentSubmit(
    (jid: string, key: string) => importsApi.rollback(jid, key),
    (j) => {
      queryClient.setQueryData(['import', j.id], j);
      void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'import' });
      setConfirm(null);
      setNotice(t('import.rolledBack'));
    },
  );

  const upload = async () => {
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    setNotice(null);
    try {
      const j = await importsApi.upload(file);
      queryClient.setQueryData(['import', j.id], j);
      void queryClient.invalidateQueries({ queryKey: ['imports'] });
      setJobId(j.id);
    } catch (e) {
      setUploadError(e);
    } finally {
      setUploading(false);
    }
  };

  const j = job.data;
  return (
    <div className="max-w-5xl">
      <PageHeader title={t('import.title')} subtitle={t('import.hint')} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <div className="flex flex-col gap-3">
            <Field label={t('import.file')}>
              {(id) => (
                <input
                  id={id}
                  type="file"
                  accept=".xlsx,.csv"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              )}
            </Field>
            {uploadError ? <ErrorBox error={uploadError} /> : null}
            <div>
              <Button onClick={() => void upload()} disabled={!file || uploading}>
                {uploading ? t('common.loading') : t('import.upload')}
              </Button>
            </div>
          </div>
        </Card>
        <Card title={t('import.templates')}>
          <div className="flex flex-col gap-2">
            <p className="text-sm text-slate-600">{t('import.templatesHint')}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setTemplateError(null);
                  downloadTemplate('xlsx').catch(setTemplateError);
                }}
              >
                {t('import.templateXlsx')}
              </Button>
              {SECTIONS.map((sec) => (
                <Button
                  key={sec}
                  variant="ghost"
                  onClick={() => {
                    setTemplateError(null);
                    downloadTemplate('csv', sec).catch(setTemplateError);
                  }}
                >
                  {t('import.templateCsv', { section: t(`import.sections.${sec}`) })}
                </Button>
              ))}
            </div>
            {templateError ? <ErrorBox error={templateError} /> : null}
          </div>
        </Card>
      </div>
      {notice ? (
        <div className="mt-4">
          <SuccessBox>{notice}</SuccessBox>
        </div>
      ) : null}
      {job.isLoading ? <Spinner label={t('common.loading')} /> : null}
      {job.error ? (
        <div className="mt-4">
          <ErrorBox error={job.error} />
        </div>
      ) : null}
      {j ? (
        <div className="mt-4">
          <JobView
            job={j}
            onApply={() => setConfirm('apply')}
            onRollback={() => setConfirm('rollback')}
          />
        </div>
      ) : null}
      <Card title={t('import.history')}>
        <DataTable<ImportJob>
          rows={jobs.items}
          rowKey={(x) => x.id}
          isLoading={jobs.isLoading}
          error={jobs.error}
          onRetry={() => void jobs.refetch()}
          empty={t('import.historyEmpty')}
          hasMore={jobs.hasNextPage}
          loadingMore={jobs.isFetchingNextPage}
          onLoadMore={() => void jobs.fetchNextPage()}
          onRowClick={(x) => {
            setNotice(null);
            setJobId(x.id);
          }}
          columns={[
            { key: 'date', title: t('common.date'), render: (x) => formatDateTime(x.createdAt) },
            {
              key: 'status',
              title: t('common.status'),
              render: (x) => (
                <Badge tone={statusTone(x.status)}>{t(`enums.importStatus.${x.status}`)}</Badge>
              ),
            },
            { key: 'rows', title: t('import.rows'), render: (x) => x.summary?.rows ?? '—' },
            {
              key: 'errors',
              title: t('import.errors'),
              render: (x) => (x.errors ?? []).length,
            },
          ]}
        />
      </Card>
      <ConfirmDialog
        open={confirm === 'apply'}
        title={t('import.apply')}
        busy={apply.isPending}
        error={apply.error}
        onClose={() => setConfirm(null)}
        onConfirm={() => j && apply.mutate(j.id)}
      >
        {t('import.applyConfirm')}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === 'rollback'}
        title={t('import.rollback')}
        danger
        busy={rollback.isPending}
        error={rollback.error}
        onClose={() => setConfirm(null)}
        onConfirm={() => j && rollback.mutate(j.id)}
      >
        {t('import.rollbackConfirm')}
      </ConfirmDialog>
    </div>
  );
}

function JobView({
  job,
  onApply,
  onRollback,
}: {
  job: ImportJob;
  onApply: () => void;
  onRollback: () => void;
}) {
  const { t } = useI18n();
  const errors = job.errors ?? [];
  const preview = job.preview ?? [];
  const previewCols = preview[0] ? Object.keys(preview[0]) : [];
  const tone = statusTone(job.status);
  const sm = job.summary;
  const labels = { UZS: t('enums.currency.UZS'), USD: t('enums.currency.USD') };
  const moneyList = (m: Record<Currency, string> | undefined) =>
    m
      ? (Object.entries(m) as Array<[Currency, string]>)
          .filter(([, v]) => Number(v) !== 0)
          .map(([c, v]) => formatMoney(v, c, labels))
          .join(', ') || '—'
      : '—';
  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          {t('import.job', { id: job.id.slice(0, 8) })}
          <Badge tone={tone}>{t(`enums.importStatus.${job.status}`)}</Badge>
          <span className="text-xs font-normal text-slate-500">
            {formatDateTime(job.createdAt)}
          </span>
        </span>
      }
      actions={
        <>
          {job.status === 'VALIDATED' && errors.length === 0 ? (
            <Button onClick={onApply}>{t('import.apply')}</Button>
          ) : null}
          {job.status === 'APPLIED' ? (
            <Button variant="danger" onClick={onRollback}>
              {t('import.rollback')}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <dt className="text-slate-500">{t('import.rows')}</dt>
          <dd>
            {sm
              ? t('import.rowsBySection', {
                  total: sm.rows,
                  stock: sm.stockRows,
                  customers: sm.customerRows,
                  suppliers: sm.supplierRows,
                })
              : '—'}
          </dd>
          <dt className="text-slate-500">{t('import.products')}</dt>
          <dd>{sm?.products ?? '—'}</dd>
          <dt className="text-slate-500">{t('import.totalUnits')}</dt>
          <dd>
            {sm ? `${sm.totalUnits} (${t('import.fullPacks', { count: sm.fullPacks })})` : '—'}
          </dd>
          <dt className="text-slate-500">{t('import.stockValue')}</dt>
          <dd>{moneyList(sm?.stockValue)}</dd>
          <dt className="text-slate-500">{t('import.customerDebt')}</dt>
          <dd>{moneyList(sm?.customerDebt)}</dd>
          <dt className="text-slate-500">{t('import.customerAdvance')}</dt>
          <dd>{moneyList(sm?.customerAdvance)}</dd>
          <dt className="text-slate-500">{t('import.supplierDebt')}</dt>
          <dd>{moneyList(sm?.supplierDebt)}</dd>
          <dt className="text-slate-500">{t('import.newCounterparties')}</dt>
          <dd>
            {sm
              ? t('import.newCounterpartiesValue', {
                  customers: sm.newCustomers,
                  suppliers: sm.newSuppliers,
                })
              : '—'}
          </dd>
          <dt className="text-slate-500">{t('import.errors')}</dt>
          <dd className={errors.length ? 'font-medium text-red-700' : ''}>{errors.length}</dd>
          {job.openingDocumentId ? (
            <>
              <dt className="text-slate-500">{t('documents.related')}</dt>
              <dd>
                <DocLink id={job.openingDocumentId} />
              </dd>
            </>
          ) : null}
        </dl>
        {errors.length ? (
          <div>
            <p className="mb-2 text-sm text-red-700">{t('import.fixErrors')}</p>
            <Table>
              <thead className="bg-slate-50">
                <tr>
                  <Th>{t('import.sheet')}</Th>
                  <Th>{t('import.row')}</Th>
                  <Th>{t('import.field')}</Th>
                  <Th>{t('import.message')}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {errors.slice(0, 500).map((e, i) => (
                  <tr key={i}>
                    <Td>{e.sheet}</Td>
                    <Td>{e.row}</Td>
                    <Td>{e.field ?? '—'}</Td>
                    <Td className="whitespace-normal">{e.message}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        ) : null}
        {preview.length ? (
          <div>
            <p className="mb-2 text-sm font-medium">{t('import.preview')}</p>
            <Table>
              <thead className="bg-slate-50">
                <tr>
                  {previewCols.map((c) => (
                    <Th key={c}>{c}</Th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.map((r, i) => (
                  <tr key={i}>
                    {previewCols.map((c) => (
                      <Td key={c}>{r[c] ?? '—'}</Td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        ) : !errors.length ? (
          <EmptyState text={t('common.empty')} />
        ) : null}
      </div>
    </Card>
  );
}

function statusTone(status: ImportJob['status']): 'green' | 'red' | 'indigo' | 'gray' {
  if (status === 'APPLIED') return 'green';
  if (status === 'FAILED') return 'red';
  if (status === 'VALIDATED') return 'indigo';
  return 'gray';
}
