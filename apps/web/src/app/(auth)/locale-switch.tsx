'use client';

import { useI18n } from '@/lib/i18n';

export function LocaleSwitch() {
  const { locale, setLocale } = useI18n();
  return (
    <button
      type="button"
      className="text-xs text-slate-500 hover:text-slate-800"
      onClick={() => setLocale(locale === 'UZ_LATN' ? 'UZ_CYRL' : 'UZ_LATN')}
    >
      {locale === 'UZ_LATN' ? 'Кирилл' : 'Lotin'}
    </button>
  );
}
