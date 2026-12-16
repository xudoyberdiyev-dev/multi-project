/**
 * Ranglar palitrasi (egasi tanlagan, 15-dekabr): zamonaviy oq fon + binafsha urg'u.
 *
 * Yagona manba: mobil ilova (`apps/mobile/src/theme.ts`) shu obyektdan oladi. Veb panel CSS
 * o'zgaruvchilarini ishlatadi (`apps/web/src/app/globals.css`) — qiymatlar bir xilligini veb testi
 * tekshiradi, shuning uchun rangni o'zgartirsangiz ikkala joyda ham o'zgartiring.
 */
export const palette = {
  primary: '#7C3AED',
  primaryHover: '#6D28D9',
  primaryActive: '#5B21B6',
  /** Faol menyu bandi / tanlangan qator foni. */
  primarySoft: '#F3EEFF',
  primaryBorder: '#DDD6FE',
  /** Tugma ustidagi matn (binafsha fonda). */
  onPrimary: '#FFFFFF',

  bg: '#FAFAFA',
  card: '#FFFFFF',
  border: '#EAEAEA',

  text: '#111827',
  text2: '#6B7280',
  text3: '#9CA3AF',

  /** To'langan ("To'landi"). */
  success: '#067647',
  successBg: '#ECFDF3',
  /** Nasiya. */
  warning: '#B54708',
  warningBg: '#FFF7E6',
  /** Qarz, xatolar. */
  danger: '#B42318',
  dangerBg: '#FEF0EF',
} as const;

export type PaletteKey = keyof typeof palette;

export const theme = {
  colors: palette,
  /** Burchak radiusi (px). */
  radius: 10,
  /** Asosiy shrift oilasi. */
  fontFamily: 'Inter',
} as const;

export type Theme = typeof theme;
