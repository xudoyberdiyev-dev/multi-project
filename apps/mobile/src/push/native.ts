import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { Platform } from 'react-native';

/** Bildirishnoma bosilganda keladigan ma'lumot (`identifier` — takroriy ishlovdan saqlash uchun). */
export interface OpenedNotification {
  id: string;
  data: unknown;
}

export interface PermissionState {
  granted: boolean;
  canAskAgain: boolean;
}

/** Expo modullari ustidan yupqa qatlam: testlarda soxtasi beriladi. */
export interface PushNative {
  platform: string;
  isDevice(): boolean;
  /** `app.json` → `expo.extra.eas.projectId` (EAS loyihasi yaratilganda qo'shiladi). */
  projectId(): string | undefined;
  getPermission(): Promise<PermissionState>;
  requestPermission(): Promise<PermissionState>;
  /** Android 8+: kanal bo'lmasa bildirishnoma ko'rinmaydi. */
  ensureChannel(): Promise<void>;
  getToken(projectId: string): Promise<string>;
  /** Ilova yopiq turganda bosilgan bildirishnoma (bir marta o'qiladi). */
  lastOpened(): OpenedNotification | null;
  onOpened(listener: (n: OpenedNotification) => void): () => void;
}

const toPermission = (p: Notifications.NotificationPermissionsStatus): PermissionState => ({
  granted: p.granted || p.ios?.status === IosAuthorizationStatus.PROVISIONAL || false,
  canAskAgain: p.canAskAgain,
});

const toOpened = (r: Notifications.NotificationResponse): OpenedNotification => ({
  id: r.notification.request.identifier,
  data: r.notification.request.content.data,
});

export const ANDROID_CHANNEL = 'default';

export const expoPushNative: PushNative = {
  platform: Platform.OS,
  isDevice: () => Device.isDevice,
  projectId() {
    const extra = Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined;
    const id = extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    return typeof id === 'string' && id.trim() ? id.trim() : undefined;
  },
  getPermission: async () => toPermission(await Notifications.getPermissionsAsync()),
  requestPermission: async () => toPermission(await Notifications.requestPermissionsAsync()),
  async ensureChannel() {
    if (Platform.OS !== 'android') return;
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
      name: 'Multishop',
      importance: AndroidImportance.DEFAULT,
    });
  },
  async getToken(projectId) {
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  },
  lastOpened() {
    const r = Notifications.getLastNotificationResponse();
    if (!r) return null;
    Notifications.clearLastNotificationResponse();
    return toOpened(r);
  },
  onOpened(listener) {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => listener(toOpened(r)));
    return () => sub.remove();
  },
};

/** Ilova ochiq turganda ham banner ko'rsatiladi (ovozsiz, belgisiz). */
export function installForegroundHandler(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}
