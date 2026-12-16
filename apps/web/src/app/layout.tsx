import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { LOCALE_COOKIE, parseLocale } from '@/lib/i18n/translate';
import { Providers } from './providers';
import './globals.css';

export const metadata: Metadata = {
  title: 'Multi shop',
  description: 'Savdo va ombor tizimi — veb panel',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <html lang={locale === 'UZ_CYRL' ? 'uz-Cyrl' : 'uz-Latn'}>
      <body>
        <Providers locale={locale}>{children}</Providers>
      </body>
    </html>
  );
}
