import { buildReportQuery } from './reports';

const base = {
  currency: 'UZS' as const,
  from: '2026-12-01',
  to: '2026-12-15',
  locationId: 'loc1',
  productId: 'p1',
  saleKind: 'RETAIL' as const,
  groupBy: '' as const,
  overdueOnly: true,
  sort: 'profit' as const,
  limit: '20',
};

describe('report query', () => {
  it('sends only the filters the report accepts', () => {
    expect(buildReportQuery('sales', base)).toEqual({
      currency: 'UZS',
      from: '2026-12-01',
      to: '2026-12-15',
      locationId: 'loc1',
      saleKind: 'RETAIL',
      groupBy: 'day',
    });
    expect(buildReportQuery('debtors', base)).toEqual({ currency: 'UZS', overdueOnly: true });
    expect(buildReportQuery('expenses', base).groupBy).toBe('month');
    expect(buildReportQuery('stock', base)).toEqual({
      currency: 'UZS',
      locationId: 'loc1',
      productId: 'p1',
    });
  });

  it('passes sort and a valid limit for the top customers report', () => {
    expect(buildReportQuery('top-customers', base)).toMatchObject({ sort: 'profit', limit: 20 });
    expect(buildReportQuery('top-customers', { ...base, limit: '500' })).not.toHaveProperty(
      'limit',
    );
  });
});
