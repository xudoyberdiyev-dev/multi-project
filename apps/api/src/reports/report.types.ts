import { Currency } from '@prisma/client';

export type ReportColumnType = 'text' | 'number' | 'money' | 'date' | 'currency';

export interface ReportColumn {
  key: string;
  title: string;
  type: ReportColumnType;
  /** Faqat `cost.view` bilan ko'rinadi (tannarx/foyda). */
  cost?: boolean;
}

export type ReportCell = string | number | null;
export type ReportRow = Record<string, ReportCell>;

/** Umumiy hisobot javobi (web panel `Report` turi). Pul — satr, sonlar — son, sana — `YYYY-MM-DD`. */
export interface ReportResult {
  name: string;
  currency: Currency;
  from: string | null;
  to: string | null;
  groupBy?: string | null;
  columns: { key: string; title: string; type: ReportColumnType }[];
  rows: ReportRow[];
  totals: ReportRow | null;
}
