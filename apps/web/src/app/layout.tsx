import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { LOCALE_COOKIE, parseLocale } from '@/lib/i18n/translate';
import { Providers } from './providers';
import './globals.css';

/** Asosiy shrift (egasi tanlagan): build paytida yuklab olinadi va sayt bilan birga beriladi. */
const inter = Inter({
  subsets: ['latin', 'cyrillic'],
  display: 'swap',
  variable: '--font-inter',
});

export const metadata: Metadata = {
  title: 'Multi shop',
  description: 'Savdo va ombor tizimi — veb panel',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <html lang={locale === 'UZ_CYRL' ? 'uz-Cyrl' : 'uz-Latn'} className={inter.variable}>
      <body>
        <Providers locale={locale}>{children}</Providers>
      </body>
    </html>
  );
}
