'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import cyrl from '@/messages/uz-Cyrl.json';
import latn from '@/messages/uz-Latn.json';
import type { Locale } from '@multishop/shared/api-types';
import { LOCALE_COOKIE, flatten, translate, type Dict, type Params } from './translate';

const DICTS: Record<Locale, Dict> = {
  UZ_LATN: flatten(latn),
  UZ_CYRL: flatten(cyrl),
};

export interface I18n {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string, params?: Params) => string;
  has: (key: string) => boolean;
}

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({
  children,
  initialLocale,
}: {
  children: ReactNode;
  initialLocale: Locale;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = l === 'UZ_CYRL' ? 'uz-Cyrl' : 'uz-Latn';
  }, []);
  const value = useMemo<I18n>(() => {
    const dict = DICTS[locale];
    return {
      locale,
      setLocale,
      t: (key, params) => translate(dict, key, params),
      has: (key) => key in dict,
    };
  }, [locale, setLocale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}

export function useT() {
  return useI18n().t;
}
