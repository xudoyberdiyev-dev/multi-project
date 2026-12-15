import type { Report, ReportColumn } from '@multishop/shared/api-types';
import { buildReportQuery } from '@multishop/shared/reports';
import { columnTitle, formatCell, isIsoDate, reportCards } from './report-view';

const labels = { UZS: "so'm", USD: '$' };
const col = (type: ReportColumn['type'], title = 'Summa'): ReportColumn => ({
  key: 'k',
  title,
  type,
});

describe('report view helpers', () => {
  it('formats money cells exactly (no float rounding)', () => {
    expect(formatCell('0.10', col('money'), 'USD', labels)).toBe('$0.10');
    expect(formatCell('12345678901234.55', col('money'), 'USD', labels)).toBe(
      '$12 345 678 901 234.55',
    );
    expect(formatCell('1500000.00', col('money'), 'UZS', labels)).toBe("1 500 000 so'm");
  });

  it('formats numbers, empty cells and text', () => {
    expect(formatCell(12, col('number'), 'UZS', labels)).toBe('12');
    expect(formatCell(null, col('text'), 'UZS', labels)).toBe('—');
    expect(formatCell('Ali', col('text'), 'UZS', labels)).toBe('Ali');
  });

  it('transliterates column titles for the Cyrillic locale', () => {
    expect(columnTitle(col('money', 'Qarz'), 'UZ_LATN')).toBe('Qarz');
    expect(columnTitle(col('money', 'Qarz'), 'UZ_CYRL')).toBe('Қарз');
  });

  it('truncates long reports for the phone screen', () => {
    const report = {
      rows: Array.from({ length: 150 }, (_, i) => ({ k: i })),
    } as unknown as Report;
    expect(reportCards(report)).toMatchObject({ total: 150, truncated: true });
    expect(reportCards(report).rows).toHaveLength(100);
  });

  it('validates ISO dates', () => {
    expect(isIsoDate('2026-12-15')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('15.12.2026')).toBe(false);
  });

  it('builds report queries only with filters the report accepts', () => {
    const base = {
      currency: 'UZS' as const,
      from: '2026-12-01',
      to: '2026-12-15',
      locationId: '',
      productId: '',
      saleKind: '' as const,
      groupBy: '' as const,
      overdueOnly: true,
      sort: 'volume' as const,
      limit: '20',
    };
    expect(buildReportQuery('debtors', base)).toEqual({ currency: 'UZS', overdueOnly: true });
    expect(buildReportQuery('sales', base)).toEqual({
      currency: 'UZS',
      from: '2026-12-01',
      to: '2026-12-15',
      groupBy: 'day',
    });
  });
});
