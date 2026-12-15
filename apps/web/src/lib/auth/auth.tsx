'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { authApi, meApi } from '@/lib/api/endpoints';
import { SESSION_EXPIRED_EVENT } from '@/lib/api/browser';
import type { Me } from '@multishop/shared/api-types';
import { useI18n } from '@/lib/i18n';
import { qk } from '@/lib/queries';

interface AuthState {
  me: Me | undefined;
  isLoading: boolean;
  error: unknown;
  can: (permission: string | null) => boolean;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const { locale, setLocale } = useI18n();

  const meQuery = useQuery({
    queryKey: qk.me,
    queryFn: meApi.get,
    staleTime: 60_000,
    retry: false,
  });
  const me = meQuery.data;

  // Til foydalanuvchi profilidan (PATCH /me bilan saqlanadi).
  useEffect(() => {
    if (me && me.locale !== locale) setLocale(me.locale);
    // faqat profil yuklanganda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.locale]);

  useEffect(() => {
    const onExpired = () => {
      queryClient.clear();
      const next = pathname && pathname !== '/' ? `&next=${encodeURIComponent(pathname)}` : '';
      router.replace(`/login?expired=1${next}`);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [queryClient, router, pathname]);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      queryClient.clear();
      router.replace('/login');
    }
  }, [queryClient, router]);

  const value = useMemo<AuthState>(() => {
    const perms = new Set(me?.permissions ?? []);
    return {
      me,
      isLoading: meQuery.isLoading,
      error: meQuery.error,
      can: (p) => p === null || perms.has(p),
      logout,
    };
  }, [me, meQuery.isLoading, meQuery.error, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function useCan() {
  return useAuth().can;
}
