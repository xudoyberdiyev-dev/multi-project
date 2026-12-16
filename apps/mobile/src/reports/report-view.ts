import type {
  Currency,
  Locale,
  Report,
  ReportCell,
  ReportColumn,
  ReportName,
} from '@multishop/shared/api-types';
import { formatDate } from '@multishop/shared/format';
import { latinToCyrillic } from '@multishop/shared/i18n/translit';
import { formatMoney, formatNumber } from '@multishop/shared/money';

/** Mobil ilovada ko'rsatiladigan hisobotlar (qolganlari — web panelda). */
export const MOBILE_REPORTS: ReportName[] = ['sales', 'cash', 'debtors', 'top-customers', 'stock'];

/** Telefon ekraniga sig'ishi uchun ko'rsatiladigan qatorlar chegarasi. */
export const MAX_ROWS = 100;

/** Ustun sarlavhasi serverdan lotinda keladi — kirill tanlanganda transliteratsiya qilinadi. */
export function columnTitle(column: ReportColumn, locale: Locale): string {
  return locale === 'UZ_CYRL' ? latinToCyrillic(column.title) : column.title;
}

/** Hisobot katagini ustun turiga qarab matnga aylantiradi (pul — decimal.js orqali, float emas). */
export function formatCell(
  cell: ReportCell | undefined,
  column: ReportColumn,
  currency: Currency,
  currencyLabels: { UZS: string; USD: string },
): string {
  if (cell === null || cell === undefined || cell === '') return '—';
  switch (column.type) {
    case 'money':
      return formatMoney(String(cell), currency, currencyLabels);
    case 'number':
      return formatNumber(String(cell), 2, true);
    case 'date':
      return formatDate(String(cell));
    default:
      return String(cell);
  }
}

/** Mobil ekranda: birinchi ustun — sarlavha, qolganlari — kalit/qiymat juftliklari. */
export function reportCards(report: Report, limit = MAX_ROWS) {
  const rows = report.rows.slice(0, limit);
  return { rows, total: report.rows.length, truncated: report.rows.length > rows.length };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isIsoDate = (s: string): boolean => {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
};
