import type { Locale } from '@multishop/shared/api-types';
import { buildCyrillicMessages } from '@multishop/shared/i18n/translit';
import {
  flatten,
  translate,
  type Dict,
  type MessageTree,
  type Params,
} from '@multishop/shared/i18n/translate';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { messages } from './messages';

/** Lotin — manba; kirill — transliteratsiya (FR-TIZ-08), modul yuklanganda bir marta. */
const LATN: Dict = flatten(messages as MessageTree);
const CYRL: Dict = flatten(buildCyrillicMessages(messages as MessageTree));

export const DICTS: Record<Locale, Dict> = { UZ_LATN: LATN, UZ_CYRL: CYRL };

export type TFunction = (key: string, params?: Params) => string;

export interface I18n {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: TFunction;
  has: (key: string) => boolean;
}

export function makeT(locale: Locale): TFunction {
  const dict = DICTS[locale];
  return (key, params) => translate(dict, key, params);
}

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({
  children,
  initialLocale = 'UZ_LATN',
}: {
  children: ReactNode;
  initialLocale?: Locale;
}) {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const value = useMemo<I18n>(() => {
    const dict = DICTS[locale];
    return {
      locale,
      setLocale,
      t: (key, params) => translate(dict, key, params),
      has: (key) => key in dict,
    };
  }, [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
