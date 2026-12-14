import type { Currency, GroupBy, ReportName, ReportQuery, SaleKind } from '@/lib/api/types';

/** Har hisobot qabul qiladigan filtrlar (docs/sprint-5.md, ReportQuery). */
export type Filter =
  | 'period'
  | 'location'
  | 'saleKind'
  | 'product'
  | 'groupBy'
  | 'overdueOnly'
  | 'top';
export const FILTERS: Record<ReportName, Filter[]> = {
  sales: ['period', 'location', 'saleKind', 'groupBy'],
  stock: ['location', 'product'],
  movements: ['period', 'location', 'product'],
  'product-profit': ['period', 'location', 'saleKind', 'product'],
  debtors: ['overdueOnly'],
  'top-customers': ['period', 'location', 'saleKind', 'top'],
  'supplier-debts': [],
  cash: ['period'],
  expenses: ['period', 'location', 'groupBy'],
};
/** Standart guruhlash: savdo — kun, xarajat — oy. */
export const DEFAULT_GROUP: Partial<Record<ReportName, GroupBy>> = {
  sales: 'day',
  expenses: 'month',
};

/** Tanlangan filtrlardan so'rov (faqat shu hisobotga tegishlilari). */
export function buildReportQuery(
  name: ReportName,
  f: {
    currency: Currency;
    from: string;
    to: string;
    locationId: string;
    productId: string;
    saleKind: SaleKind | '';
    groupBy: GroupBy | '';
    overdueOnly: boolean;
    sort: 'volume' | 'profit';
    limit: string;
  },
): ReportQuery {
  const has = (x: Filter) => FILTERS[name].includes(x);
  const limit = Number.parseInt(f.limit, 10);
  return {
    currency: f.currency,
    ...(has('period') && f.from ? { from: f.from } : {}),
    ...(has('period') && f.to ? { to: f.to } : {}),
    ...(has('location') && f.locationId ? { locationId: f.locationId } : {}),
    ...(has('product') && f.productId ? { productId: f.productId } : {}),
    ...(has('saleKind') && f.saleKind ? { saleKind: f.saleKind } : {}),
    ...(has('groupBy') ? { groupBy: f.groupBy || DEFAULT_GROUP[name] || 'day' } : {}),
    ...(has('overdueOnly') && f.overdueOnly ? { overdueOnly: true } : {}),
    ...(has('top') ? { sort: f.sort } : {}),
    ...(has('top') && limit >= 1 && limit <= 100 ? { limit } : {}),
  };
}
