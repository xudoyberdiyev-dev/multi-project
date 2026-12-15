'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { isApiProblem } from '@multishop/shared/problem';
import type { Locale } from '@multishop/shared/api-types';
import { I18nProvider } from '@/lib/i18n';

export function Providers({ children, locale }: { children: ReactNode; locale: Locale }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: false,
            // Biznes/ruxsat xatolarida qayta urinish ma'nosiz; faqat tarmoq va 5xx.
            retry: (count, error) =>
              count < 2 && isApiProblem(error) && (error.isNetwork || error.status >= 500),
          },
          mutations: { retry: false },
        },
      }),
  );
  return (
    <I18nProvider initialLocale={locale}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </I18nProvider>
  );
}
