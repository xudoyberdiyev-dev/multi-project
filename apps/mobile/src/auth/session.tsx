import type { Locale, Me } from '@multishop/shared/api-types';
import { isApiProblem } from '@multishop/shared/problem';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useI18n } from '../i18n';
import { useServices } from '../services';
import { can as canFn, type Permission } from './permissions';

export type SessionStatus = 'loading' | 'signedOut' | 'signedIn' | 'error';
/** Nega chiqildi: sessiya muddati tugadi yoki PIN ko'p marta noto'g'ri kiritildi. */
export type SignOutReason = 'expired' | 'pinWiped' | null;

export interface Session {
  status: SessionStatus;
  me: Me | null;
  error: unknown;
  reason: SignOutReason;
  login(phone: string, password: string): Promise<void>;
  logout(reason?: SignOutReason): Promise<void>;
  reload(): Promise<void>;
  setLocale(locale: Locale): Promise<void>;
  can(permission: Permission): boolean;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const { api, endpoints, pins, push, deviceName, onSessionExpired } = useServices();
  const queryClient = useQueryClient();
  const { setLocale: setUiLocale } = useI18n();
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [reason, setReason] = useState<SignOutReason>(null);
  const mounted = useRef(true);

  const signedIn = useCallback(
    (user: Me) => {
      setMe(user);
      setUiLocale(user.locale);
      setError(null);
      setReason(null);
      setStatus('signedIn');
    },
    [setUiLocale],
  );

  const signOutLocal = useCallback(
    async (why: SignOutReason) => {
      await pins.clear().catch(() => undefined);
      queryClient.clear();
      if (!mounted.current) return;
      setMe(null);
      setReason(why);
      setStatus('signedOut');
    },
    [pins, queryClient],
  );

  /** Saqlangan sessiyani tekshiradi va /me ni oladi (holat faqat javobdan keyin o'zgaradi). */
  const load = useCallback(async () => {
    try {
      if (!(await api.hasSession())) {
        await signOutLocal(null);
        return;
      }
      signedIn(await endpoints.me.get());
    } catch (e) {
      if (isApiProblem(e) && e.status === 401) {
        await signOutLocal('expired');
      } else if (mounted.current) {
        setError(e);
        setStatus('error');
      }
    }
  }, [api, endpoints, signOutLocal, signedIn]);

  const reload = useCallback(async () => {
    setStatus('loading');
    await load();
  }, [load]);

  useEffect(() => {
    mounted.current = true;
    // `load` holatni faqat birinchi `await` dan keyin o'zgartiradi (sinxron setState yo'q).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const unsubscribe = onSessionExpired(() => void signOutLocal('expired'));
    return () => {
      mounted.current = false;
      unsubscribe();
    };
  }, [load, onSessionExpired, signOutLocal]);

  const value = useMemo<Session>(
    () => ({
      status,
      me,
      error,
      reason,
      async login(phone, password) {
        await api.login(phone, password, deviceName);
        // Yangi foydalanuvchi — oldingi PIN va kesh qolmasin.
        await pins.clear();
        queryClient.clear();
        signedIn(await endpoints.me.get());
      },
      async logout(why = null) {
        // Sessiya hali tirik: push tokeni serverdan o'chiriladi (xato chiqishni to'xtatmaydi).
        await push.unregister().catch(() => undefined);
        await api.logout();
        await signOutLocal(why);
      },
      reload,
      async setLocale(locale) {
        setUiLocale(locale);
        const updated = await endpoints.me.update({ locale });
        setMe(updated);
      },
      can: (permission) => canFn(me, permission),
    }),
    [
      status,
      me,
      error,
      reason,
      api,
      deviceName,
      pins,
      push,
      queryClient,
      signedIn,
      endpoints,
      signOutLocal,
      reload,
      setUiLocale,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
