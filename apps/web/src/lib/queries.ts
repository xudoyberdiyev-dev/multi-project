'use client';

import { useQueries, useQuery } from '@tanstack/react-query';
import {
  catalogApi,
  customersApi,
  dashboardApi,
  locationsApi,
  suppliersApi,
} from '@/lib/api/endpoints';
import type { Product } from '@multishop/shared/api-types';

const LONG = 5 * 60_000;

/** Ma'lumotnomalar — uzoq keshlanadi, mutatsiyadan keyin invalidate qilinadi. */
export const qk = {
  me: ['me'] as const,
  locations: ['locations'] as const,
  categories: ['categories'] as const,
  attributes: (categoryId: string) => ['attributes', categoryId] as const,
  brands: ['brands'] as const,
  packConfigs: ['pack-configs'] as const,
  product: (id: string) => ['product', id] as const,
  customer: (id: string) => ['customer', id] as const,
  supplier: (id: string) => ['supplier', id] as const,
  rate: ['rate'] as const,
};

export const useLocations = () =>
  useQuery({ queryKey: qk.locations, queryFn: locationsApi.list, staleTime: LONG });
export const useCategories = () =>
  useQuery({ queryKey: qk.categories, queryFn: catalogApi.categories, staleTime: LONG });
export const useBrands = () =>
  useQuery({ queryKey: qk.brands, queryFn: catalogApi.brands, staleTime: LONG });
export const usePackConfigs = () =>
  useQuery({ queryKey: qk.packConfigs, queryFn: catalogApi.packConfigs, staleTime: LONG });
export const useAttributes = (categoryId: string | null | undefined) =>
  useQuery({
    queryKey: qk.attributes(categoryId ?? ''),
    queryFn: () => catalogApi.attributes(categoryId!),
    enabled: !!categoryId,
    staleTime: LONG,
  });
export const useRate = () =>
  useQuery({ queryKey: qk.rate, queryFn: dashboardApi.rate, staleTime: LONG, retry: false });

export const useProduct = (id: string | null | undefined) =>
  useQuery({
    queryKey: qk.product(id ?? ''),
    queryFn: () => catalogApi.product(id!),
    enabled: !!id,
    staleTime: LONG,
  });

/**
 * Ro'yxatlarda (qoldiq, hujjat qatorlari) faqat `productId` keladi — nomlar alohida, keshlangan
 * holda olinadi.
 */
export function useProductsMap(ids: Array<string | null | undefined>): Map<string, Product> {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  const results = useQueries({
    queries: unique.map((id) => ({
      queryKey: qk.product(id),
      queryFn: () => catalogApi.product(id),
      staleTime: LONG,
    })),
  });
  const map = new Map<string, Product>();
  results.forEach((r) => {
    if (r.data) map.set(r.data.id, r.data);
  });
  return map;
}

export const useCustomer = (id: string | null | undefined, enabled = true) =>
  useQuery({
    queryKey: qk.customer(id ?? ''),
    queryFn: () => customersApi.get(id!),
    enabled: !!id && enabled,
    staleTime: 30_000,
  });

export const useSupplier = (id: string | null | undefined, enabled = true) =>
  useQuery({
    queryKey: qk.supplier(id ?? ''),
    queryFn: () => suppliersApi.get(id!),
    enabled: !!id && enabled,
    staleTime: 30_000,
  });

export function productLabel(p: Pick<Product, 'name' | 'article' | 'color'> | undefined): string {
  if (!p) return '…';
  return [p.name, p.article, p.color].filter(Boolean).join(' · ');
}
