import { palette, theme } from '@multishop/shared/theme';

/**
 * Mobil ranglar — yagona manba `packages/shared/src/theme.ts` (egasi tanlagan palitra, 15-dekabr).
 * Rangni o'sha faylda o'zgartiring; bu yerda faqat ekranlar ishlatadigan nomlar.
 */
export const colors = {
  bg: palette.bg,
  card: palette.card,
  text: palette.text,
  text2: palette.text2,
  text3: palette.text3,
  /** Ikkinchi darajali matn (= text2). */
  muted: palette.text2,
  border: palette.border,
  primary: palette.primary,
  primaryHover: palette.primaryHover,
  primaryActive: palette.primaryActive,
  primarySoft: palette.primarySoft,
  primaryBorder: palette.primaryBorder,
  primaryText: palette.onPrimary,
  danger: palette.danger,
  dangerBg: palette.dangerBg,
  warning: palette.warning,
  warningBg: palette.warningBg,
  success: palette.success,
  successBg: palette.successBg,
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const radius = theme.radius;
