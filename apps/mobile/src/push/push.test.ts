import * as Notifications from 'expo-notifications';
import { createEndpoints } from '../api/endpoints';
import { memoryStorage } from '../lib/secure-storage';
import { createTestServices } from '../test/harness';
import { expoPushNative, installForegroundHandler, type PushNative } from './native';
import { createPushService, PUSH_KEYS } from './push';
import { pushTarget } from './routes';

// Hech qanday haqiqiy Expo/APNs/FCM chaqiruvi yo'q: native modullar soxta.
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  setNotificationHandler: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponse: jest.fn(() => null),
  clearLastNotificationResponse: jest.fn(),
  AndroidImportance: { DEFAULT: 3 },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
}));
jest.mock('expo-device', () => ({ isDevice: true }));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { eas: { projectId: 'proj-123' } } }, easConfig: null },
}));

const N = jest.mocked(Notifications);
const TOKEN = 'ExponentPushToken[abc123]';
const perm = (granted: boolean, canAskAgain = true) =>
  ({
    granted,
    canAskAgain,
    status: granted ? 'granted' : 'undetermined',
    expires: 'never',
  }) as never;

async function setup(native: PushNative = expoPushNative, initial: Record<string, string> = {}) {
  const { services, calls } = await createTestServices({
    signedIn: true,
    routes: {
      'POST me/push-devices': { status: 200, body: { ok: true } },
      [`DELETE me/push-devices/${encodeURIComponent(TOKEN)}`]: { status: 204 },
    },
  });
  const storage = memoryStorage(initial);
  const warn = jest.fn();
  const push = createPushService({ storage, endpoints: services.endpoints, native, warn });
  const posts = () => calls.filter((c) => c.method === 'POST' && c.path === 'me/push-devices');
  const deletes = () => calls.filter((c) => c.method === 'DELETE');
  return { push, storage, warn, posts, deletes };
}

beforeEach(() => {
  jest.clearAllMocks();
  N.getPermissionsAsync.mockResolvedValue(perm(false));
  N.requestPermissionsAsync.mockResolvedValue(perm(true));
  N.getExpoPushTokenAsync.mockResolvedValue({ type: 'expo', data: TOKEN });
});

describe('PushService with expo-notifications (mocked)', () => {
  it('asks permission once, gets the Expo token with the EAS projectId and registers it', async () => {
    const { push, storage, posts } = await setup();
    await expect(push.register('UZ_CYRL')).resolves.toBe('registered');

    expect(N.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(N.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'proj-123' });
    // jest-expo standart platformasi — iOS: Android kanali yaratilmaydi.
    expect(N.setNotificationChannelAsync).not.toHaveBeenCalled();
    expect(posts()).toHaveLength(1);
    expect(JSON.parse(posts()[0]!.init.body as string)).toEqual({
      expoPushToken: TOKEN,
      platform: 'ios',
      locale: 'UZ_CYRL',
    });
    expect(storage.data.get(PUSH_KEYS.token)).toBe(TOKEN);
    expect(storage.data.get(PUSH_KEYS.asked)).toBe('1');
  });

  it('respects a denial: never asks again on its own, only after a user action', async () => {
    N.requestPermissionsAsync.mockResolvedValue(perm(false));
    const { push, posts } = await setup();
    await expect(push.register('UZ_LATN')).resolves.toBe('denied');
    await expect(push.register('UZ_LATN')).resolves.toBe('denied');
    expect(N.requestPermissionsAsync).toHaveBeenCalledTimes(1);

    N.requestPermissionsAsync.mockResolvedValue(perm(true));
    await expect(push.register('UZ_LATN', { userAction: true })).resolves.toBe('registered');
    expect(N.requestPermissionsAsync).toHaveBeenCalledTimes(2);
    expect(posts()).toHaveLength(1);
  });

  it('does not ask when the OS forbids asking again', async () => {
    N.getPermissionsAsync.mockResolvedValue(perm(false, false));
    const { push } = await setup();
    await expect(push.register('UZ_LATN', { userAction: true })).resolves.toBe('denied');
    expect(N.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('skips registration without an EAS projectId and warns (dev)', async () => {
    const native: PushNative = { ...expoPushNative, projectId: () => undefined };
    const { push, warn, posts } = await setup(native);
    await expect(push.register('UZ_LATN')).resolves.toBe('noProjectId');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('projectId'));
    expect(N.getPermissionsAsync).not.toHaveBeenCalled();
    expect(posts()).toHaveLength(0);
  });

  it('skips simulators/emulators and web', async () => {
    const { push } = await setup({ ...expoPushNative, isDevice: () => false });
    await expect(push.register('UZ_LATN')).resolves.toBe('unsupported');
    const web = await setup({ ...expoPushNative, platform: 'web' });
    await expect(web.push.register('UZ_LATN')).resolves.toBe('unsupported');
    expect(N.getPermissionsAsync).not.toHaveBeenCalled();
  });

  it('reports a failed token request as error without throwing', async () => {
    N.getPermissionsAsync.mockResolvedValue(perm(true));
    N.getExpoPushTokenAsync.mockRejectedValue(new Error('offline'));
    const { push, posts } = await setup();
    await expect(push.register('UZ_LATN')).resolves.toBe('error');
    expect(posts()).toHaveLength(0);
  });

  it('unregisters the stored token (logout) and forgets it', async () => {
    const { push, storage, deletes } = await setup(expoPushNative, { [PUSH_KEYS.token]: TOKEN });
    await push.unregister();
    expect(deletes().map((c) => c.path)).toEqual([`me/push-devices/${encodeURIComponent(TOKEN)}`]);
    expect(storage.data.has(PUSH_KEYS.token)).toBe(false);
    await push.unregister();
    expect(deletes()).toHaveLength(1);
  });

  it('toggle off unregisters and blocks registration; toggle on registers again', async () => {
    N.getPermissionsAsync.mockResolvedValue(perm(true));
    const { push, posts, deletes } = await setup();
    await push.register('UZ_LATN');
    await expect(push.setEnabled(false, 'UZ_LATN')).resolves.toBe('off');
    expect(deletes()).toHaveLength(1);
    await expect(push.isEnabled()).resolves.toBe(false);
    await expect(push.register('UZ_LATN')).resolves.toBe('off');

    await expect(push.setEnabled(true, 'UZ_LATN')).resolves.toBe('registered');
    await expect(push.isEnabled()).resolves.toBe(true);
    expect(posts()).toHaveLength(2);
  });

  it('turning on keeps the switch off when the phone denies permission', async () => {
    N.requestPermissionsAsync.mockResolvedValue(perm(false));
    const { push } = await setup();
    await expect(push.setEnabled(true, 'UZ_LATN')).resolves.toBe('denied');
    await expect(push.isEnabled()).resolves.toBe(false);
  });

  it('delivers a tapped notification once, including the cold-start one', async () => {
    let listener: ((r: unknown) => void) | undefined;
    N.addNotificationResponseReceivedListener.mockImplementation((l) => {
      listener = l as (r: unknown) => void;
      return { remove: jest.fn() } as never;
    });
    const response = (id: string, data: object) =>
      ({ notification: { request: { identifier: id, content: { data } } } }) as never;
    N.getLastNotificationResponse.mockReturnValue(response('n1', { type: 'LOW_STOCK' }));

    const { push } = await setup();
    const opened = jest.fn();
    push.onOpened(opened);
    expect(N.clearLastNotificationResponse).toHaveBeenCalled();
    listener!(response('n1', { type: 'LOW_STOCK' }));
    listener!(response('n2', { type: 'OVERDUE_DEBT' }));
    expect(opened.mock.calls.map((c) => c[0].id)).toEqual(['n1', 'n2']);
  });

  it('installs a foreground handler that shows a silent banner', async () => {
    installForegroundHandler();
    const { handleNotification } = N.setNotificationHandler.mock.calls[0]![0]!;
    await expect(handleNotification({} as never)).resolves.toEqual({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    });
  });
});

describe('pushTarget', () => {
  const all = ['home', 'sales', 'stock', 'customers', 'menu'] as const;
  const tabs = [...all];

  it('maps API routes to tab + screen with validated params', () => {
    expect(pushTarget({ route: { screen: 'CustomerDetail', params: { id: 'c1' } } }, tabs)).toEqual(
      { tab: 'CustomersTab', screen: 'CustomerDetail', params: { id: 'c1' } },
    );
    expect(
      pushTarget({ route: { screen: 'CustomersList', params: { sort: 'debt' } } }, tabs),
    ).toEqual({ tab: 'CustomersTab', screen: 'CustomersList', params: { sort: 'debt' } });
    expect(
      pushTarget(
        { route: { screen: 'ProductStock', params: { productId: 'p1', locationId: 'l1' } } },
        tabs,
      ),
    ).toEqual({
      tab: 'StockTab',
      screen: 'ProductStock',
      params: { productId: 'p1', locationId: 'l1' },
    });
    expect(pushTarget({ route: { screen: 'StockList', params: { lowOnly: true } } }, tabs)).toEqual(
      { tab: 'StockTab', screen: 'StockList', params: { lowOnly: true } },
    );
    expect(pushTarget({ route: { screen: 'Notifications' } }, tabs)).toEqual({
      tab: 'HomeTab',
      screen: 'Notifications',
      params: undefined,
    });
  });

  it('falls back to Notifications for unknown/invalid routes or hidden tabs', () => {
    const notifications = { tab: 'HomeTab', screen: 'Notifications', params: undefined };
    expect(pushTarget({ route: { screen: 'Evil', params: {} } }, tabs)).toEqual(notifications);
    expect(pushTarget({ route: { screen: 'CustomerDetail', params: { id: 5 } } }, tabs)).toEqual(
      notifications,
    );
    expect(pushTarget({}, tabs)).toEqual(notifications);
    expect(
      pushTarget({ route: { screen: 'CustomerDetail', params: { id: 'c1' } } }, ['home', 'menu']),
    ).toEqual(notifications);
    expect(pushTarget({ route: { screen: 'Notifications' } }, ['menu'])).toBeNull();
    expect(pushTarget(null, tabs)).toBeNull();
  });
});

describe('push endpoints', () => {
  it('builds register/unregister paths', async () => {
    const api = { post: jest.fn(async () => ({})), request: jest.fn(async () => undefined) };
    const e = createEndpoints(api as never);
    await e.push.register({ expoPushToken: TOKEN, platform: 'ios' });
    await e.push.unregister(TOKEN);
    expect(api.post).toHaveBeenCalledWith('me/push-devices', {
      expoPushToken: TOKEN,
      platform: 'ios',
    });
    expect(api.request).toHaveBeenCalledWith(
      'DELETE',
      'me/push-devices/ExponentPushToken%5Babc123%5D',
    );
  });
});
