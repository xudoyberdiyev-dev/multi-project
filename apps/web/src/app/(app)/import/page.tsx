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
  Input,
  PageHeader,
  Spinner,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { importsApi } from '@/lib/api/endpoints';
import type { ImportJob } from '@/lib/api/types';
import { formatDateTime } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useDocumentSubmit } from '@/lib/use-submit';

/** S-90 Boshlang'ich qoldiq importi: yuklash → tekshiruv natijasi → qo'llash → (kerak bo'lsa) bekor qilish. */
export default function ImportPage() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [jobId, setJobId] = useState('');
  const [openId, setOpenId] = useState('');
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
      void queryClient.invalidateQueries();
      setConfirm(null);
      setNotice(t('import.applied'));
    },
  );
  const rollback = useDocumentSubmit(
    (jid: string, key: string) => importsApi.rollback(jid, key),
    (j) => {
      queryClient.setQueryData(['import', j.id], j);
      void queryClient.invalidateQueries();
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
                  accept=".xlsx,.xls,.csv,.json,.zip"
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
        <Card>
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (openId.trim()) {
                setNotice(null);
                setJobId(openId.trim());
              }
            }}
          >
            <Field label={t('import.openJob')}>
              {(id) => <Input id={id} value={openId} onChange={(e) => setOpenId(e.target.value)} />}
            </Field>
            <Button type="submit" variant="secondary" disabled={!openId.trim()}>
              {t('common.open')}
            </Button>
          </form>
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
  const tone =
    job.status === 'APPLIED'
      ? 'green'
      : job.status === 'FAILED'
        ? 'red'
        : job.status === 'VALIDATED'
          ? 'indigo'
          : 'gray';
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
          <dd>{job.summary?.rows ?? '—'}</dd>
          <dt className="text-slate-500">{t('import.products')}</dt>
          <dd>{job.summary?.products ?? '—'}</dd>
          <dt className="text-slate-500">{t('import.totalUnits')}</dt>
          <dd>{job.summary?.totalUnits ?? '—'}</dd>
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
                  <Th>{t('import.row')}</Th>
                  <Th>{t('import.field')}</Th>
                  <Th>{t('import.message')}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {errors.slice(0, 500).map((e, i) => (
                  <tr key={i}>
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
