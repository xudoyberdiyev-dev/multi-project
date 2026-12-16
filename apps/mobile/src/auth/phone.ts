/** API bilan bir xil (apps/api/src/common/validation): xalqaro format, masalan +998901234567. */
export const PHONE_PATTERN = /^\+[1-9]\d{7,14}$/;

/** "+998 (90) 123-45-67" → "+998901234567"; "998…" → "+998…". */
export function normalizePhone(input: string): string {
  const compact = input.replace(/[\s()\-.]/g, '');
  return /^\d/.test(compact) ? `+${compact}` : compact;
}
