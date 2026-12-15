/**
 * PIN qulfi qoidalari (FR-TIZ-03) — sof funksiyalar, UI va xotiradan mustaqil.
 *
 * - PIN 4 raqam; bir xil raqamlar (1111) va ketma-ketlik (1234, 4321) qabul qilinmaydi.
 * - Ilova fonga o'tib `LOCK_TIMEOUT_MS` dan keyin qaytsa — qulf (sovuq ishga tushishda ham qulf).
 * - Ketma-ket `MAX_PIN_ATTEMPTS` marta noto'g'ri PIN — sessiya o'chiriladi (tokenlar va PIN),
 *   foydalanuvchi telefon + parol bilan qayta kiradi.
 */
export const PIN_LENGTH = 4;
export const MAX_PIN_ATTEMPTS = 5;

export type PinProblem = 'LENGTH' | 'DIGITS' | 'WEAK';

export function checkNewPin(pin: string): PinProblem | null {
  if (pin.length !== PIN_LENGTH) return 'LENGTH';
  if (!/^\d+$/.test(pin)) return 'DIGITS';
  const digits = [...pin].map(Number);
  const same = digits.every((d) => d === digits[0]);
  const step = digits[1]! - digits[0]!;
  const sequential =
    (step === 1 || step === -1) && digits.every((d, i) => i === 0 || d - digits[i - 1]! === step);
  return same || sequential ? 'WEAK' : null;
}

/** Fondan qaytganda qulflash kerakmi. `backgroundAt` — fonga o'tgan vaqt (ms) yoki null. */
export function shouldLockOnResume(
  backgroundAt: number | null,
  now: number,
  timeoutMs: number,
): boolean {
  if (backgroundAt === null) return false;
  return now - backgroundAt >= timeoutMs;
}

export interface FailureResult {
  attempts: number;
  remaining: number;
  /** Urinishlar tugadi — sessiyani o'chirish. */
  wipe: boolean;
}

export function registerFailure(previousAttempts: number): FailureResult {
  const attempts = Math.max(0, previousAttempts) + 1;
  const remaining = Math.max(0, MAX_PIN_ATTEMPTS - attempts);
  return { attempts, remaining, wipe: remaining === 0 };
}
