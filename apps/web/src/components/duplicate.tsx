'use client';

import { useState } from 'react';
import { isApiProblem } from '@multishop/shared/problem';
import { useI18n } from '@/lib/i18n';
import { ConfirmDialog } from './confirm';

export const isDuplicateWarning = (e: unknown) =>
  isApiProblem(e) && e.code === 'PHONE_DUPLICATE_WARNING';

/**
 * 409 PHONE_DUPLICATE_WARNING (FR-MIJ-02): "Baribir saqlash" — xuddi shu ma'lumot
 * `confirmDuplicate: true` bilan qayta yuboriladi.
 */
export function useDuplicateGuard<TInput extends { confirmDuplicate?: boolean }, TResult>(
  save: (input: TInput) => Promise<TResult>,
  onSaved: (result: TResult) => void,
) {
  const [pending, setPending] = useState<TInput | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const run = async (input: TInput) => {
    setBusy(true);
    setError(null);
    try {
      const result = await save(input);
      setPending(null);
      onSaved(result);
    } catch (e) {
      if (isDuplicateWarning(e) && !input.confirmDuplicate) setPending(input);
      else setError(e);
    } finally {
      setBusy(false);
    }
  };

  return {
    submit: run,
    busy,
    error,
    dialogProps: {
      open: pending !== null,
      onCancel: () => setPending(null),
      onConfirm: () => pending && void run({ ...pending, confirmDuplicate: true }),
      busy,
    },
  };
}

export function DuplicateDialog({
  open,
  onCancel,
  onConfirm,
  busy,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  busy: boolean;
}) {
  const { t } = useI18n();
  return (
    <ConfirmDialog
      open={open}
      title={t('duplicate.title')}
      confirmLabel={t('duplicate.confirm')}
      busy={busy}
      onClose={onCancel}
      onConfirm={onConfirm}
    >
      {t('duplicate.text')}
    </ConfirmDialog>
  );
}
