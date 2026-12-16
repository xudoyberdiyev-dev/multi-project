'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { notificationsApi } from '@/lib/api/endpoints';
import { AuthProvider, useAuth } from '@/lib/auth/auth';
import { formatDate } from '@multishop/shared/format';
import { useI18n } from '@/lib/i18n';
import { formatNumber } from '@multishop/shared/money';
import { NAV, filterNav, homeFor, requiredPermission } from '@/lib/nav';
import { useRate } from '@/lib/queries';
import { ErrorBox, NoPermission } from './common';
import { Alert, Badge, Button, Spinner, cx } from './ui';

function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

/** Dollar kursi va "Kurs eskirgan" belgisi (FR-HIS-02). */
export function RateBadge() {
  const { t } = useI18n();
  const { data, isError } = useRate();
  if (isError) return <Badge tone="red">{t('rate.unavailable')}</Badge>;
  if (!data) return null;
  return (
    <span className="flex items-center gap-2 text-xs text-slate-600">
      {t('rate.value', { rate: formatNumber(data.rate, 2) })}
      {data.isStale ? (
        <Badge tone="amber">{t('rate.stale', { date: formatDate(data.date) })}</Badge>
      ) : null}
    </span>
  );
}

export const UNREAD_COUNT_KEY = ['notifications', 'unread-count'] as const;

/** O'qilmagan eslatmalar soni (GET /notifications/unread-count), har daqiqada yangilanadi. */
function useUnreadCount(enabled: boolean): number {
  const { data } = useQuery({
    queryKey: UNREAD_COUNT_KEY,
    queryFn: notificationsApi.unreadCount,
    enabled,
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: false,
  });
  return data?.count ?? 0;
}

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useI18n();
  const { me, can } = useAuth();
  const unread = useUnreadCount(can('notification.view'));
  const pathname = usePathname();
  const sections = filterNav(NAV, me?.permissions ?? []);
  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <nav className="flex flex-col gap-4 p-3" aria-label={t('nav.menu')}>
      {sections.map((s) => (
        <div key={s.key}>
          <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
            <span aria-hidden className="mr-1">
              {s.icon}
            </span>
            {t(`nav.sections.${s.key}`)}
          </p>
          <ul>
            {s.items.map((i) => (
              <li key={i.key}>
                <Link
                  href={i.href}
                  onClick={onNavigate}
                  className={cx(
                    'block rounded-md px-2 py-1.5 text-sm',
                    isActive(i.href)
                      ? 'bg-indigo-50 font-medium text-indigo-700'
                      : 'text-slate-700 hover:bg-slate-100',
                  )}
                >
                  {t(`nav.items.${i.key}`)}
                  {i.key === 'notifications' && unread > 0 ? (
                    <span
                      className="ml-2 inline-flex min-w-5 justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white"
                      aria-label={t('notifications.unreadCount', { count: unread })}
                    >
                      {unread > 99 ? '99+' : unread}
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Redirect({ to }: { to: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(to);
  }, [router, to]);
  return null;
}

function Guarded({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { me, isLoading, error, can } = useAuth();
  const pathname = usePathname();
  if (isLoading) return <Spinner label={t('common.loading')} />;
  if (!me) return <ErrorBox error={error} onRetry={() => window.location.reload()} />;
  const permission = requiredPermission(pathname);
  if (permission !== undefined && !can(permission)) {
    // Bosh sahifa ruxsati bo'lmasa — birinchi ruxsat etilgan bo'limga.
    if (pathname === '/') return <Redirect to={homeFor(me.permissions)} />;
    return <NoPermission />;
  }
  return <>{children}</>;
}

function ShellInner({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { me, logout } = useAuth();
  const online = useOnline();
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-60 shrink-0 border-r border-slate-200 bg-white md:block">
        <div className="border-b border-slate-100 px-4 py-4">
          <Link href="/" className="text-base font-semibold text-indigo-700">
            {t('app.name')}
          </Link>
        </div>
        <Sidebar />
      </aside>
      {menuOpen ? (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 md:hidden"
          onClick={() => setMenuOpen(false)}
        >
          <aside
            className="h-full w-64 overflow-y-auto bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <Sidebar onNavigate={() => setMenuOpen(false)} />
          </aside>
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2">
          <div className="flex items-center gap-3">
            <Button variant="ghost" className="md:hidden" onClick={() => setMenuOpen(true)}>
              ☰ {t('nav.menu')}
            </Button>
            <RateBadge />
          </div>
          <div className="flex items-center gap-3 text-sm">
            {me ? (
              <Link href="/settings/profile" className="text-slate-700 hover:underline">
                {me.fullName}
              </Link>
            ) : null}
            <Button variant="secondary" size="sm" onClick={() => void logout()}>
              {t('nav.logout')}
            </Button>
          </div>
        </header>
        {!online ? (
          <div className="px-4 pt-3">
            <Alert tone="amber">{t('common.offline')}</Alert>
          </div>
        ) : null}
        <main className="flex-1 p-4 md:p-6">
          <Guarded>{children}</Guarded>
        </main>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ShellInner>{children}</ShellInner>
    </AuthProvider>
  );
}
