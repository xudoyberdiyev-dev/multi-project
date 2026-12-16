import type { KeyValueStore } from '../lib/secure-storage';
import { randomBytes } from '../lib/random';
import { fromHex, pbkdf2Sha256, timingSafeEqual, toHex, utf8 } from '../lib/sha256';

/**
 * PIN xeshi: PBKDF2-HMAC-SHA256 (tasodifiy 16 bayt tuz) — PIN ochiq holda hech qayerda saqlanmaydi.
 * Yozuv expo-secure-store'da (Keychain/Keystore). 4 raqamli PIN'ni xesh o'zi himoya qilolmaydi —
 * asosiy himoya: xavfsiz xotira + urinishlar chegarasi (lock-state.ts).
 */
export const PIN_ITERATIONS = 10_000;

export interface PinRecord {
  v: 1;
  salt: string;
  iterations: number;
  hash: string;
}

export function hashPin(pin: string, salt: Uint8Array, iterations = PIN_ITERATIONS): string {
  return toHex(pbkdf2Sha256(utf8(pin), salt, iterations));
}

export function createPinRecord(
  pin: string,
  salt: Uint8Array = randomBytes(16),
  iterations = PIN_ITERATIONS,
): PinRecord {
  return { v: 1, salt: toHex(salt), iterations, hash: hashPin(pin, salt, iterations) };
}

export function verifyPin(pin: string, record: PinRecord): boolean {
  return timingSafeEqual(hashPin(pin, fromHex(record.salt), record.iterations), record.hash);
}

export function parsePinRecord(raw: string | null): PinRecord | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as Partial<PinRecord>;
    if (
      r.v === 1 &&
      typeof r.salt === 'string' &&
      typeof r.hash === 'string' &&
      typeof r.iterations === 'number' &&
      r.iterations >= 1
    ) {
      return r as PinRecord;
    }
  } catch {
    // buzilgan yozuv — PIN yo'q deb hisoblanadi
  }
  return null;
}

const PIN_KEY = 'ms.pin';
const ATTEMPTS_KEY = 'ms.pinAttempts';
const BIOMETRIC_KEY = 'ms.biometric';

/** PIN, noto'g'ri urinishlar soni (ilova qayta ochilganda ham saqlanadi) va biometrika belgisi. */
export function createPinStore(storage: KeyValueStore, iterations = PIN_ITERATIONS) {
  return {
    async hasPin(): Promise<boolean> {
      return parsePinRecord(await storage.getItem(PIN_KEY)) !== null;
    },
    async setPin(pin: string): Promise<void> {
      await storage.setItem(PIN_KEY, JSON.stringify(createPinRecord(pin, undefined, iterations)));
      await storage.setItem(ATTEMPTS_KEY, '0');
    },
    async verify(pin: string): Promise<boolean> {
      const record = parsePinRecord(await storage.getItem(PIN_KEY));
      return record !== null && verifyPin(pin, record);
    },
    async attempts(): Promise<number> {
      const n = Number.parseInt((await storage.getItem(ATTEMPTS_KEY)) ?? '0', 10);
      return Number.isFinite(n) && n > 0 ? n : 0;
    },
    async setAttempts(n: number): Promise<void> {
      await storage.setItem(ATTEMPTS_KEY, String(n));
    },
    async biometricEnabled(): Promise<boolean> {
      return (await storage.getItem(BIOMETRIC_KEY)) === '1';
    },
    async setBiometricEnabled(enabled: boolean): Promise<void> {
      if (enabled) await storage.setItem(BIOMETRIC_KEY, '1');
      else await storage.deleteItem(BIOMETRIC_KEY);
    },
    async clear(): Promise<void> {
      await Promise.all([
        storage.deleteItem(PIN_KEY),
        storage.deleteItem(ATTEMPTS_KEY),
        storage.deleteItem(BIOMETRIC_KEY),
      ]);
    },
  };
}

export type PinStore = ReturnType<typeof createPinStore>;
