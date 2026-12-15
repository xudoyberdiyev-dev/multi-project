import { isApiProblem } from '@multishop/shared/problem';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider } from './auth/session';
import { I18nProvider } from './i18n';
import { LockProvider } from './lock/lock-context';
import { RootNavigator } from './navigation/RootNavigator';
import { createServices, ServicesProvider, type Services } from './services';

/** 4xx (biznes xatolari, huquq yo'q) qayta so'ralmaydi; tarmoq/5xx — 2 marta. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isApiProblem(error) && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetry, staleTime: 30_000 },
      mutations: { retry: false },
    },
  });
}

/** Ilova oldingi planga chiqqanda TanStack Query ma'lumotlarni yangilaydi. */
function useAppFocus() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'));
    return () => sub.remove();
  }, []);
}

export default function App({
  services: injectedServices,
  queryClient: injectedClient,
}: {
  /** Testlar uchun: soxta servislar va query klienti. */
  services?: Services;
  queryClient?: QueryClient;
}) {
  const [services] = useState(() => injectedServices ?? createServices());
  const [queryClient] = useState(() => injectedClient ?? createQueryClient());
  useAppFocus();
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ServicesProvider services={services}>
          <I18nProvider>
            <SessionProvider>
              <LockProvider>
                <RootNavigator />
              </LockProvider>
            </SessionProvider>
          </I18nProvider>
        </ServicesProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
