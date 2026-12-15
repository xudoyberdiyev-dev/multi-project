'use client';

import { useI18n } from '@/lib/i18n';

export function LocaleSwitch() {
  const { locale, setLocale } = useI18n();
  return (
    <button
      type="button"
      className="text-xs text-text-2 hover:text-text"
      onClick={() => setLocale(locale === 'UZ_LATN' ? 'UZ_CYRL' : 'UZ_LATN')}
    >
      {locale === 'UZ_LATN' ? 'Кирилл' : 'Lotin'}
    </button>
  );
}
