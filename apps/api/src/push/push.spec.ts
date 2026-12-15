import { Locale, NotificationType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EXPO_RECEIPTS_URL, EXPO_SEND_URL, ExpoMessage } from './expo-push.client';
import { buildPushContent } from './push-messages';
import { pushConfigFromEnv, PushService, RECEIPT_DELAY_MS } from './push.service';

/** Tarmoq yo'q: global fetch har testda soxta (jest.fn). */
type FetchMock = jest.Mock<Promise<Response>, [string, RequestInit]>;

const json = (body: unknown, status = 200): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  }) as Response;

const msg = (to: string): ExpoMessage => ({ to, title: 't', body: 'b' });
const token = (i: number) => `ExponentPushToken[tok-${i}]`;

function setup(enabled = true) {
  const prisma = {
    pushDevice: { updateMany: jest.fn().mockResolvedValue({ count: 0 }), findMany: jest.fn() },
    user: { findMany: jest.fn() },
  };
  const svc = new PushService(prisma as unknown as PrismaService);
  svc.configure({ enabled, accessToken: undefined });
  const fetchMock: FetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  return { svc, prisma, fetchMock };
}

/** send so'roviga: har xabar uchun ok chipta (`id-<token>`), `dead` dagilar — DeviceNotRegistered. */
function expoSend(fetchMock: FetchMock, dead: string[] = []) {
  fetchMock.mockImplementation((url, init) => {
    if (url !== EXPO_SEND_URL) return Promise.resolve(json({ data: {} }));
    const body = JSON.parse(String(init.body)) as ExpoMessage[];
    return Promise.resolve(
      json({
        data: body.map((m) =>
          dead.includes(m.to)
            ? {
                status: 'error',
                message: 'not registered',
                details: { error: 'DeviceNotRegistered' },
              }
            : { status: 'ok', id: `id-${m.to}` },
        ),
      }),
    );
  });
}

const realFetch = global.fetch;
afterAll(() => {
  global.fetch = realFetch;
});

describe('PushService', () => {
  it('reads PUSH_ENABLED and EXPO_ACCESS_TOKEN from env', () => {
    expect(pushConfigFromEnv({})).toEqual({ enabled: false, accessToken: undefined });
    expect(pushConfigFromEnv({ PUSH_ENABLED: '1' }).enabled).toBe(false);
    expect(pushConfigFromEnv({ PUSH_ENABLED: 'true', EXPO_ACCESS_TOKEN: 'x' })).toEqual({
      enabled: true,
      accessToken: 'x',
    });
  });

  it('sends nothing when disabled', async () => {
    const { svc, fetchMock, prisma } = setup(false);
    expect(await svc.sendMessages([msg(token(1))])).toEqual({ sent: 0, failed: 0, disabled: 0 });
    expect(
      await svc.sendForNotifications('c1', [
        { id: 'n1', type: NotificationType.RATE_STALE, payload: {} },
      ]),
    ).toEqual({ sent: 0, failed: 0, disabled: 0 });
    svc.enqueueForNotifications('c1', [
      { id: 'n1', type: NotificationType.RATE_STALE, payload: {} },
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });

  it('splits messages into batches of at most 100', async () => {
    const { svc, fetchMock } = setup();
    expoSend(fetchMock);
    const messages = Array.from({ length: 250 }, (_, i) => msg(token(i)));
    const r = await svc.sendMessages(messages);
    expect(r).toEqual({ sent: 250, failed: 0, disabled: 0 });
    const sizes = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init.body)).length);
    expect(sizes).toEqual([100, 100, 50]);
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).toBe(EXPO_SEND_URL);
      expect(init.method).toBe('POST');
      expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
    }
    expect(svc.pendingReceipts).toBe(250);
  });

  it('adds the access token header when configured', async () => {
    const { svc, fetchMock } = setup();
    svc.configure({ accessToken: 'secret-token' });
    expoSend(fetchMock);
    await svc.sendMessages([msg(token(1))]);
    const headers = fetchMock.mock.calls[0]![1].headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer secret-token');
  });

  it('disables devices whose ticket says DeviceNotRegistered', async () => {
    const { svc, fetchMock, prisma } = setup();
    expoSend(fetchMock, [token(2)]);
    prisma.pushDevice.updateMany.mockResolvedValue({ count: 1 });
    const r = await svc.sendMessages([msg(token(1)), msg(token(2)), msg(token(3))]);
    expect(r).toEqual({ sent: 2, failed: 1, disabled: 1 });
    expect(prisma.pushDevice.updateMany).toHaveBeenCalledWith({
      where: { expoPushToken: { in: [token(2)] }, disabledAt: null },
      data: { disabledAt: expect.any(Date) },
    });
  });

  it('keeps going when a batch fails', async () => {
    const { svc, fetchMock } = setup();
    let call = 0;
    fetchMock.mockImplementation((_url, init) => {
      call += 1;
      if (call === 1) return Promise.resolve(json({ errors: ['boom'] }, 500));
      const body = JSON.parse(String(init.body)) as ExpoMessage[];
      return Promise.resolve(json({ data: body.map((m) => ({ status: 'ok', id: m.to })) }));
    });
    const r = await svc.sendMessages(Array.from({ length: 150 }, (_, i) => msg(token(i))));
    expect(r).toEqual({ sent: 50, failed: 100, disabled: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('checks receipts after the delay and disables unregistered devices', async () => {
    const { svc, fetchMock, prisma } = setup();
    expoSend(fetchMock);
    const t0 = 1_000_000;
    await svc.sendMessages([msg(token(1)), msg(token(2)), msg(token(3))], t0);
    fetchMock.mockReset();

    // Hali erta — so'ralmaydi.
    expect(await svc.checkReceipts(t0 + 60_000)).toEqual({ checked: 0, disabled: 0 });
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue(
      json({
        data: {
          [`id-${token(1)}`]: { status: 'ok' },
          [`id-${token(2)}`]: { status: 'error', details: { error: 'DeviceNotRegistered' } },
          // token(3) kvitansiyasi hali tayyor emas
        },
      }),
    );
    prisma.pushDevice.updateMany.mockResolvedValue({ count: 1 });
    const r = await svc.checkReceipts(t0 + RECEIPT_DELAY_MS);
    expect(r).toEqual({ checked: 2, disabled: 1 });
    expect(fetchMock.mock.calls[0]![0]).toBe(EXPO_RECEIPTS_URL);
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1].body))).toEqual({
      ids: [`id-${token(1)}`, `id-${token(2)}`, `id-${token(3)}`],
    });
    expect(prisma.pushDevice.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { expoPushToken: { in: [token(2)] }, disabledAt: null } }),
    );
    expect(svc.pendingReceipts).toBe(1);

    // 24 soatdan keyin javobsiz kvitansiya tashlanadi.
    fetchMock.mockResolvedValue(json({ data: {} }));
    await svc.checkReceipts(t0 + 25 * 60 * 60 * 1000);
    expect(svc.pendingReceipts).toBe(0);
  });

  it('sends one message per notification and device, in the user locale', async () => {
    const { svc, fetchMock, prisma } = setup();
    expoSend(fetchMock);
    prisma.user.findMany.mockResolvedValue([
      { id: 'u1', locale: Locale.UZ_LATN },
      { id: 'u2', locale: Locale.UZ_CYRL },
    ]);
    prisma.pushDevice.findMany.mockResolvedValue([
      { expoPushToken: token(1), userId: 'u1' },
      { expoPushToken: token(2), userId: 'u2' },
    ]);
    const r = await svc.sendForNotifications('c1', [
      { id: 'n1', type: NotificationType.LOW_STOCK, payload: { count: 2, items: [] } },
    ]);
    expect(r.sent).toBe(2);
    const where = prisma.user.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ companyId: 'c1', isActive: true });
    const sent = JSON.parse(String(fetchMock.mock.calls[0]![1].body)) as ExpoMessage[];
    expect(sent.map((m) => [m.to, m.title])).toEqual([
      [token(1), 'Kam qoldiq'],
      [token(2), 'Кам қолдиқ'],
    ]);
    expect(sent[0]).toMatchObject({ sound: 'default', channelId: 'default' });
  });
});

describe('buildPushContent', () => {
  it('routes a single overdue customer to the customer card', () => {
    const c = buildPushContent(
      {
        id: 'n1',
        type: NotificationType.OVERDUE_DEBT,
        payload: { date: '2026-12-15', count: 1, customers: [{ customerId: 'c-1', name: 'Ali' }] },
      },
      Locale.UZ_LATN,
    );
    expect(c.title).toBe("Muddati o'tgan qarzlar");
    expect(c.body).toBe("1 ta mijozning qarzi muddati o'tgan: Ali");
    expect(c.data).toEqual({
      notificationId: 'n1',
      type: 'OVERDUE_DEBT',
      route: { screen: 'CustomerDetail', params: { id: 'c-1' } },
    });
  });

  it('routes many overdue customers to the debt-sorted list; names stay as written', () => {
    const c = buildPushContent(
      {
        id: 'n1',
        type: NotificationType.OVERDUE_DEBT,
        payload: { count: 5, customers: [{ customerId: 'a', name: 'Shavkat' }] },
      },
      Locale.UZ_CYRL,
    );
    expect(c.title).toBe('Муддати ўтган қарзлар');
    expect(c.body).toBe('5 та мижознинг қарзи муддати ўтган: Shavkat');
    expect(c.data.route).toEqual({ screen: 'CustomersList', params: { sort: 'debt' } });
  });

  it('routes low stock to the product or the low-stock list', () => {
    const one = buildPushContent(
      {
        id: 'n',
        type: NotificationType.LOW_STOCK,
        payload: {
          count: 1,
          items: [{ productId: 'p', locationId: 'l', name: 'Krossovka', article: 'A1' }],
        },
      },
      Locale.UZ_LATN,
    );
    expect(one.body).toBe('1 ta tovar kam qoldi: Krossovka A1');
    expect(one.data.route).toEqual({
      screen: 'ProductStock',
      params: { productId: 'p', locationId: 'l' },
    });
    const many = buildPushContent(
      { id: 'n', type: NotificationType.LOW_STOCK, payload: { count: 3, items: [] } },
      Locale.UZ_LATN,
    );
    expect(many.data.route).toEqual({ screen: 'StockList', params: { lowOnly: true } });
  });

  it('describes a stale or missing rate', () => {
    const stale = buildPushContent(
      { id: 'n', type: NotificationType.RATE_STALE, payload: { rateDate: '2026-12-10' } },
      Locale.UZ_LATN,
    );
    expect(stale.body).toContain('10.12.2026');
    expect(stale.data.route).toEqual({ screen: 'Notifications' });
    const missing = buildPushContent(
      { id: 'n', type: NotificationType.RATE_STALE, payload: { rateDate: null } },
      Locale.UZ_LATN,
    );
    expect(missing.body).toBe('Dollar kursi hali kiritilmagan.');
  });

  it('clips long bodies', () => {
    const c = buildPushContent(
      {
        id: 'n',
        type: NotificationType.OVERDUE_DEBT,
        payload: { count: 3, customers: [{ name: 'X'.repeat(300) }] },
      },
      Locale.UZ_LATN,
    );
    expect(c.body.length).toBeLessThanOrEqual(178);
    expect(c.body.endsWith('…')).toBe(true);
  });
});
