import type { Product } from '@multishop/shared/api-types';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useEndpoints } from './services';

const LONG = 5 * 60_000;

export const qk = {
  locations: ['locations'] as const,
  product: (id: string) => ['product', id] as const,
  dashboard: ['dashboard'] as const,
  unread: ['notifications', 'unread'] as const,
};

export function useLocations() {
  const api = useEndpoints();
  return useQuery({ queryKey: qk.locations, queryFn: api.locations.list, staleTime: LONG });
}

export function useProduct(id: string | null | undefined) {
  const api = useEndpoints();
  return useQuery({
    queryKey: qk.product(id ?? ''),
    queryFn: () => api.catalog.product(id!),
    enabled: !!id,
    staleTime: LONG,
  });
}

/** Ro'yxatlarda faqat `productId` keladi — nomlar alohida, keshlangan holda. */
export function useProductsMap(ids: (string | null | undefined)[]): Map<string, Product> {
  const api = useEndpoints();
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  const results = useQueries({
    queries: unique.map((id) => ({
      queryKey: qk.product(id),
      queryFn: () => api.catalog.product(id),
      staleTime: LONG,
    })),
  });
  const map = new Map<string, Product>();
  results.forEach((r) => {
    if (r.data) map.set(r.data.id, r.data);
  });
  return map;
}

export function productLabel(p: Pick<Product, 'name' | 'article' | 'color'> | undefined): string {
  if (!p) return '';
  return [p.name, p.article, p.color].filter(Boolean).join(' · ');
}
