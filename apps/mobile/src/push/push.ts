import type { Locale } from '@multishop/shared/api-types';
import type { Endpoints } from '../api/endpoints';
import type { KeyValueStore } from '../lib/secure-storage';
import type { OpenedNotification, PushNative } from './native';

/**
 * Push holati: `registered` — token serverda; `off` — foydalanuvchi Menyu'da o'chirgan;
 * `unsupported` — emulyator yoki web; `noProjectId` — EAS loyihasi yo'q (docs/mobile.md);
 * `denied` — telefon ruxsat bermagan (qayta so'ralmaydi); `error` — tarmoq/Expo xatosi.
 */
export type PushStatus = 'registered' | 'off' | 'unsupported' | 'noProjectId' | 'denied' | 'error';

/** Qurilma darajasidagi sozlamalar (foydalanuvchi almashganda ham saqlanadi). */
export const PUSH_KEYS = {
  enabled: 'multishop.push.enabled',
  asked: 'multishop.push.asked',
  token: 'multishop.push.token',
} as const;

export interface PushService {
  isEnabled(): Promise<boolean>;
  /**
   * Kirish + qulf ochilgandan keyin. Ruxsat faqat bir marta so'raladi; rad etilsa qayta so'ralmaydi
   * (`userAction` — Menyu'dagi tugma bosilganda, tizim yana so'rashga ruxsat bersa).
   */
  register(locale: Locale, opts?: { userAction?: boolean }): Promise<PushStatus>;
  /** Chiqishda (sessiya hali tirik paytda): token serverdan o'chiriladi. */
  unregister(): Promise<void>;
  setEnabled(enabled: boolean, locale: Locale): Promise<PushStatus>;
  /** Bildirishnoma bosilganda (ilova yopiq bo'lsa ham) — har biri bir marta. */
  onOpened(listener: (n: OpenedNotification) => void): () => void;
}

export interface PushDeps {
  storage: KeyValueStore;
  endpoints: Endpoints;
  native: PushNative;
  /** Dev ogohlantirishi (masalan, projectId yo'q). */
  warn?: (message: string, error?: unknown) => void;
}

const devWarn = (message: string, error?: unknown) => {
  if (__DEV__) console.warn(`[push] ${message}`, error ?? '');
};

export function createPushService({
  storage,
  endpoints,
  native,
  warn = devWarn,
}: PushDeps): PushService {
  const seen = new Set<string>();

  const isEnabled = async () => (await storage.getItem(PUSH_KEYS.enabled)) !== '0';

  const unregister = async () => {
    const token = await storage.getItem(PUSH_KEYS.token);
    if (!token) return;
    try {
      await endpoints.push.unregister(token);
    } catch (e) {
      warn('unregister failed', e);
    } finally {
      await storage.deleteItem(PUSH_KEYS.token);
    }
  };

  const register: PushService['register'] = async (locale, opts = {}) => {
    if (!(await isEnabled())) return 'off';
    if (native.platform !== 'ios' && native.platform !== 'android') return 'unsupported';
    if (!native.isDevice()) return 'unsupported';
    const projectId = native.projectId();
    if (!projectId) {
      warn('expo.extra.eas.projectId yo‘q — push o‘chirilgan (docs/mobile.md: EAS loyihasi)');
      return 'noProjectId';
    }
    try {
      let permission = await native.getPermission();
      if (!permission.granted) {
        const asked = (await storage.getItem(PUSH_KEYS.asked)) === '1';
        if (!permission.canAskAgain || (asked && !opts.userAction)) return 'denied';
        await storage.setItem(PUSH_KEYS.asked, '1');
        permission = await native.requestPermission();
        if (!permission.granted) return 'denied';
      }
      await native.ensureChannel();
      const token = await native.getToken(projectId);
      const previous = await storage.getItem(PUSH_KEYS.token);
      if (previous && previous !== token) await unregister();
      await endpoints.push.register({
        expoPushToken: token,
        platform: native.platform as 'ios' | 'android',
        locale,
      });
      await storage.setItem(PUSH_KEYS.token, token);
      return 'registered';
    } catch (e) {
      warn('register failed', e);
      return 'error';
    }
  };

  return {
    isEnabled,
    register,
    unregister,
    async setEnabled(enabled, locale) {
      if (!enabled) {
        await storage.setItem(PUSH_KEYS.enabled, '0');
        await unregister();
        return 'off';
      }
      await storage.setItem(PUSH_KEYS.enabled, '1');
      const status = await register(locale, { userAction: true });
      // Yoqib bo'lmadi — tugma o'chiq holatda qoladi, sabab foydalanuvchiga ko'rsatiladi.
      if (status !== 'registered') await storage.setItem(PUSH_KEYS.enabled, '0');
      return status;
    },
    onOpened(listener) {
      const deliver = (n: OpenedNotification) => {
        if (seen.has(n.id)) return;
        seen.add(n.id);
        listener(n);
      };
      const unsubscribe = native.onOpened(deliver);
      const cold = native.lastOpened();
      if (cold) deliver(cold);
      return unsubscribe;
    },
  };
}

/** Testlar va qo'llab-quvvatlanmaydigan muhit uchun: hech narsa qilmaydi. */
export const unsupportedPushNative: PushNative = {
  platform: 'web',
  isDevice: () => false,
  projectId: () => undefined,
  getPermission: async () => ({ granted: false, canAskAgain: false }),
  requestPermission: async () => ({ granted: false, canAskAgain: false }),
  ensureChannel: async () => undefined,
  getToken: async () => {
    throw new Error('push is not supported');
  },
  lastOpened: () => null,
  onOpened: () => () => undefined,
};
