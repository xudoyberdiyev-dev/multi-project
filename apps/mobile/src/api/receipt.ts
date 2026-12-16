import type { Locale, ReceiptFormat } from '@multishop/shared/api-types';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { Endpoints } from './endpoints';

export class ShareUnavailableError extends Error {
  constructor() {
    super('Sharing is not available on this device');
    this.name = 'ShareUnavailableError';
  }
}

/** Fayl nomi uchun xavfsiz qism: faqat harf, raqam, `-`, `_`. */
export function receiptFileName(number: string, format: ReceiptFormat): string {
  const safe = number.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'chek';
  return `chek-${safe}-${format}.pdf`;
}

/**
 * S-26 Chek: `GET /documents/{id}/receipt` (PDF, Bearer bilan) → ilovaning kesh papkasiga yoziladi →
 * tizim "Ulashish" oynasi (Telegram, printer ilovasi, saqlash va h.k.).
 */
export async function shareReceipt(
  endpoints: Pick<Endpoints, 'documents'>,
  documentId: string,
  number: string,
  format: ReceiptFormat,
  locale: Locale,
  dialogTitle: string,
): Promise<string> {
  if (!(await Sharing.isAvailableAsync())) throw new ShareUnavailableError();
  const bytes = await endpoints.documents.receipt(documentId, format, locale);
  const file = new File(Paths.cache, receiptFileName(number, format));
  if (file.exists) file.delete();
  await file.write(new Uint8Array(bytes));
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle,
  });
  return file.uri;
}
