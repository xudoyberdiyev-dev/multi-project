'use client';

import type { ReactNode } from 'react';
import { useI18n } from '@/lib/i18n';
import { ErrorBox } from './common';
import { Button, Modal } from './ui';

/** Qaytarib bo'lmaydigan amallar oldidan tasdiqlash oynasi (05-ekranlar.md "Umumiy holatlar"). */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  danger,
  busy,
  disabled,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: ReactNode;
  children?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  disabled?: boolean;
  error?: unknown;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={onConfirm}
            disabled={busy || disabled}
          >
            {busy ? t('common.submitting') : (confirmLabel ?? t('common.confirm'))}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm text-slate-700">
        {children}
        {error ? <ErrorBox error={error} /> : null}
      </div>
    </Modal>
  );
}
