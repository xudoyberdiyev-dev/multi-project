import type { Locale } from '@/lib/api/types';

/** Til cookie'si: server layout uni o'qib, birinchi render'dayoq to'g'ri tilni beradi. */
export const LOCALE_COOKIE = 'ms_locale';

export function parseLocale(value: string | undefined | null): Locale {
  return value === 'UZ_CYRL' ? 'UZ_CYRL' : 'UZ_LATN';
}

export type MessageTree = { [key: string]: string | MessageTree };
export type Dict = Record<string, string>;

export function flatten(tree: MessageTree, prefix = '', out: Dict = {}): Dict {
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[key] = v;
    else flatten(v, key, out);
  }
  return out;
}

export type Params = Record<string, string | number>;

/** `{name}` o'rniga qiymat qo'yadi; kalit topilmasa kalitning o'zi qaytadi. */
export function translate(dict: Dict, key: string, params?: Params): string {
  const template = dict[key];
  if (template === undefined) return key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, name: string) =>
    params[name] === undefined ? m : String(params[name]),
  );
}
