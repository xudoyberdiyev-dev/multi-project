import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import App from '../App';
import { createTestServices, ME, testQueryClient } from '../test/harness';
import type { OpenedNotification, PushNative } from './native';
import { PUSH_KEYS } from './push';

const TOKEN = 'ExponentPushToken[dev-1]';
const DASHBOARD = {
  date: '2026-12-15',
  salesToday: [],
  cashBalances: [],
  overdueDebts: { count: 0, totals: [] },
  lowStockCount: 0,
  rate: null,
};
const CUSTOMER = {
  id: 'c1',
  name: 'Bobur Ulgurji',
  phone: '+998911112233',
  type: 'WHOLESALE',
  note: null,
  smsMode: 'OFF',
  defaultDueDays: 30,
  isActive: true,
  createdAt: '2026-11-01T10:00:00Z',
  balances: [],
  totals: [],
};

/** Soxta qurilma: ruxsat bor, token tayyor; `open()` — bildirishnoma bosilishi. */
function fakeDevice(over: Partial<PushNative> = {}) {
  let listener: ((n: OpenedNotification) => void) | undefined;
  let seq = 0;
  const native: PushNative = {
    platform: 'android',
    isDevice: () => true,
    projectId: () => 'proj-1',
    getPermission: jest.fn(async () => ({ granted: false, canAskAgain: true })),
    requestPermission: jest.fn(async () => ({ granted: true, canAskAgain: true })),
    ensureChannel: jest.fn(async () => undefined),
    getToken: jest.fn(async () => TOKEN),
    lastOpened: () => null,
    onOpened: (l) => {
      listener = l;
      return () => (listener = undefined);
    },
    ...over,
  };
  const open = (data: unknown) => act(() => listener?.({ id: `n${(seq += 1)}`, data }));
  return { native, open };
}

const enterPin = async (pin: string) => {
  for (const d of pin) await fireEvent.press(screen.getByTestId(`pin-key-${d}`));
};

async function start(device = fakeDevice(), me = ME) {
  const ctx = await createTestServices({
    signedIn: true,
    pin: '2580',
    pushNative: device.native,
    routes: {
      'GET me': { status: 200, body: me },
      'GET dashboard': { status: 200, body: DASHBOARD },
      'GET notifications/unread-count': { status: 200, body: { count: 0 } },
      'GET customers/c1': { status: 200, body: CUSTOMER },
      'GET customers/c1/timeline': { status: 200, body: { items: [], nextCursor: null } },
      'POST me/push-devices': { status: 200, body: {} },
      [`DELETE me/push-devices/${encodeURIComponent(TOKEN)}`]: { status: 204 },
      'POST auth/logout': { status: 204 },
    },
  });
  await render(<App services={ctx.services} queryClient={testQueryClient()} />);
  await screen.findByTestId('lock-overlay');
  const pushCalls = () => ctx.calls.filter((c) => c.path.startsWith('me/push-devices'));
  return { ...ctx, device, pushCalls };
}

describe('push in the app', () => {
  it('registers only after the PIN unlock, asks permission once, posts the token', async () => {
    const { pushCalls, device, storage } = await start();
    expect(pushCalls()).toHaveLength(0);
    expect(device.native.requestPermission).not.toHaveBeenCalled();

    await enterPin('2580');
    await waitFor(() => expect(pushCalls()).toHaveLength(1));
    expect(device.native.requestPermission).toHaveBeenCalledTimes(1);
    expect(JSON.parse(pushCalls()[0]!.init.body as string)).toEqual({
      expoPushToken: TOKEN,
      platform: 'android',
      locale: 'UZ_LATN',
    });
    expect(storage.data.get(PUSH_KEYS.token)).toBe(TOKEN);
  });

  it('does not register users without notification.view', async () => {
    const { pushCalls, device } = await start(fakeDevice(), {
      ...ME,
      permissions: ['customer.view'],
    });
    await enterPin('2580');
    await waitFor(() => expect(screen.queryByTestId('lock-overlay')).toBeNull());
    expect(device.native.getPermission).not.toHaveBeenCalled();
    expect(pushCalls()).toHaveLength(0);
  });

  it('opens the customer from a tapped notification once unlocked', async () => {
    const { device } = await start();
    // Qulf turganda bosildi — ochilgach o'tiladi.
    await device.open({
      type: 'OVERDUE_DEBT',
      route: { screen: 'CustomerDetail', params: { id: 'c1' } },
    });
    expect(screen.queryByText('Bobur Ulgurji')).toBeNull();
    await enterPin('2580');
    expect(await screen.findByText('Bobur Ulgurji')).toBeTruthy();
  });

  it('logout removes the token on the server before signing out', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find((b) => b.style === 'destructive')?.onPress?.();
    });
    const { pushCalls, calls, storage } = await start();
    await enterPin('2580');
    await waitFor(() => expect(pushCalls()).toHaveLength(1));

    await fireEvent.press(screen.getByTestId('tab-menu'));
    await fireEvent.press(await screen.findByTestId('menu-logout'));
    await waitFor(() => expect(pushCalls()).toHaveLength(2));
    const del = pushCalls()[1]!;
    expect(del.method).toBe('DELETE');
    const order = calls.map((c) => c.path);
    expect(order.indexOf(del.path)).toBeLessThan(order.indexOf('auth/logout'));
    expect(storage.data.has(PUSH_KEYS.token)).toBe(false);
  });

  it('Menyu toggle turns push off (unregister) and back on', async () => {
    const { pushCalls } = await start();
    await enterPin('2580');
    await waitFor(() => expect(pushCalls()).toHaveLength(1));

    await fireEvent.press(screen.getByTestId('tab-menu'));
    const toggle = await screen.findByLabelText('Push bildirishnomalar');
    await waitFor(() => expect(toggle.props.value).toBe(true));
    await fireEvent(toggle, 'valueChange', false);
    await waitFor(() => expect(pushCalls().map((c) => c.method)).toEqual(['POST', 'DELETE']));
    await waitFor(() =>
      expect(screen.getByLabelText('Push bildirishnomalar').props.value).toBe(false),
    );

    await fireEvent(screen.getByLabelText('Push bildirishnomalar'), 'valueChange', true);
    await waitFor(() =>
      expect(pushCalls().map((c) => c.method)).toEqual(['POST', 'DELETE', 'POST']),
    );
  });

  it('Menyu shows why push could not be enabled (phone denied)', async () => {
    const device = fakeDevice({
      requestPermission: jest.fn(async () => ({ granted: false, canAskAgain: false })),
    });
    const { pushCalls } = await start(device);
    await enterPin('2580');
    await fireEvent.press(await screen.findByTestId('tab-menu'));
    const toggle = await screen.findByLabelText('Push bildirishnomalar');
    await waitFor(() => expect(toggle.props.value).toBe(true));
    await fireEvent(toggle, 'valueChange', false);
    await fireEvent(screen.getByLabelText('Push bildirishnomalar'), 'valueChange', true);
    expect(await screen.findByText(/bildirishnomalarga ruxsat berilmagan/)).toBeTruthy();
    expect(screen.getByLabelText('Push bildirishnomalar').props.value).toBe(false);
    expect(pushCalls()).toHaveLength(0);
  });
});
