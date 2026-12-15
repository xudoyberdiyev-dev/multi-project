import type { DocumentStatus, ImportStatus, SmsStatus } from '@multishop/shared/api-types';

/**
 * Belgi (Badge) va ogohlantirish (Alert) ohanglari — globals.css dagi rang tokenlariga bog'langan:
 * success = to'langan / muvaffaqiyat, warning = nasiya / diqqat, danger = qarz / xato,
 * primary = binafsha urg'u, neutral = oddiy.
 */
export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'primary';

/** Holat → ohang: barcha sahifalar shu yerdan oladi, bir xil holat har joyda bir xil rangda. */
export function documentStatusTone(status: DocumentStatus): Tone {
  return status === 'POSTED' ? 'success' : 'danger';
}

export function importStatusTone(status: ImportStatus): Tone {
  if (status === 'APPLIED') return 'success';
  if (status === 'FAILED') return 'danger';
  if (status === 'VALIDATED') return 'primary';
  return 'neutral';
}

export function smsStatusTone(status: SmsStatus): Tone {
  if (status === 'SENT') return 'success';
  if (status === 'FAILED') return 'danger';
  return 'warning';
}
