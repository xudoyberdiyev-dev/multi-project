import { tashkentDate } from '../src/common/time/tashkent';
import { NotificationsService } from '../src/notifications/notifications.service';
import { EXPO_SEND_URL, ExpoMessage } from '../src/push/expo-push.client';
import { PushService } from '../src/push/push.service';
import {
  API,
  createApp,
  createCompanyWithUser,
  expectProblem,
  LoggedIn,
  login,
  ownerSession,
  TestContext,
} from './helpers';
import { api, Fixture, seedRate, setupFixture } from './warehouse-fixtures';

/**
 * Sprint 6: shtrix-kodlar (katalog, aniq qidiruv, qoldiq qidiruvi) va push qurilmalari.
 * Tarmoq yo'q — Expo push so'rovlari soxta `fetch` ga ketadi.
 */
describe('Barcodes and push devices (e2e)', () => {
  let ctx: TestContext;
  let a: ReturnType<typeof api>;
  const today = tashkentDate();

  beforeAll(async () => {
    ctx = await createApp();
    a = api(ctx);
    await seedRate(ctx.prisma, today, '12800');
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  async function ok<T = any>(
    res: PromiseLike<{ status: number; body: any }>,
    status = 200,
  ): Promise<T> {
    const r = await res;
    if (r.status !== status)
      throw new Error(`expected ${status}: ${r.status} ${JSON.stringify(r.body)}`);
    return r.body as T;
  }

  // ───────────────────────────── shtrix-kod ─────────────────────────────

  describe('barcodes', () => {
    let fx: Fixture;
    beforeAll(async () => {
      fx = await setupFixture(ctx, await ownerSession(ctx));
    });

    it('sets barcodes on create and update; product shows them sorted', async () => {
      const cat = await ok(a.post('/categories', { name: 'Shtrix kategoriya' }, fx.owner), 201);
      const created = await ok(
        a.post(
          '/products',
          {
            categoryId: cat.id,
            packConfigId: fx.packed.packConfigId,
            article: 'BC-1',
            name: 'Shtrix krossovka',
            unitKind: 'PACKED',
            barcodes: [
              { code: '4006381333931', unit: 'UNIT', size: '41' },
              { code: ' 5901234123457 ', unit: 'PACK' },
              { code: 'int-40', unit: 'UNIT', size: '40' },
            ],
          },
          fx.owner,
        ),
        201,
      );
      expect(created.barcodes).toEqual([
        { code: '5901234123457', unit: 'PACK', size: '' },
        { code: 'INT-40', unit: 'UNIT', size: '40' },
        { code: '4006381333931', unit: 'UNIT', size: '41' },
      ]);

      // PATCH: berilgan ro'yxat to'liq almashtiriladi; berilmasa — o'zgarmaydi.
      const renamed = await ok(
        a.patch(`/products/${created.id}`, { name: 'Shtrix krossovka 2' }, fx.owner),
      );
      expect(renamed.barcodes).toHaveLength(3);
      const replaced = await ok(
        a.patch(
          `/products/${created.id}`,
          { barcodes: [{ code: '96385074', unit: 'UNIT', size: '42' }] },
          fx.owner,
        ),
      );
      expect(replaced.barcodes).toEqual([{ code: '96385074', unit: 'UNIT', size: '42' }]);
      // Narx yangilash kodlarni o'chirmaydi.
      const priced = await ok(
        a.put(
          `/products/${created.id}/prices`,
          { priceCurrency: 'UZS', wholesalePackPrice: '150000.00', retailUnitPrice: '12000.00' },
          fx.owner,
        ),
      );
      expect(priced.barcodes).toHaveLength(1);
      const cleared = await ok(a.patch(`/products/${created.id}`, { barcodes: [] }, fx.owner));
      expect(cleared.barcodes).toEqual([]);
    });

    it('validates codes, units and sizes', async () => {
      const bad = async (barcodes: object[], field: string, product = fx.packed.id) => {
        const res = await a.patch(`/products/${product}`, { barcodes }, fx.owner);
        expectProblem(res, 400, 'VALIDATION');
        expect(res.body.errors.map((e: { field: string }) => e.field)).toContain(field);
      };
      await bad([{ code: '4006381333932', unit: 'PACK' }], 'barcodes.0.code'); // nazorat raqami
      await bad([{ code: 'AB', unit: 'PACK' }], 'barcodes.0.code');
      await bad([{ code: 'AB_12', unit: 'PACK' }], 'barcodes.0.code');
      await bad([{ code: 'X'.repeat(33), unit: 'PACK' }], 'barcodes.0.code');
      await bad([{ code: 'ABCD', unit: 'BOX' }], 'barcodes.0.unit');
      await bad([{ code: 'ABCD', unit: 'PACK', size: '40' }], 'barcodes.0.size');
      await bad([{ code: 'ABCD', unit: 'UNIT' }], 'barcodes.0.size'); // qadoqli: o'lcham majburiy
      await bad([{ code: 'ABCD', unit: 'UNIT', size: '45' }], 'barcodes.0.size'); // konfiguratsiyada yo'q
      await bad([{ code: 'ABCD', unit: 'PACK' }], 'barcodes.0.unit', fx.piece.id); // donali — PACK yo'q
      await bad(
        [
          { code: 'abcd', unit: 'PACK' },
          { code: 'ABCD', unit: 'UNIT', size: '40' },
        ],
        'barcodes',
      );
      // UPC-A va uning 0 bilan EAN-13 ko'rinishi — bitta kod.
      await bad(
        [
          { code: '036000291452', unit: 'UNIT', size: '40' },
          { code: '0036000291452', unit: 'UNIT', size: '41' },
        ],
        'barcodes.1.code',
      );
    });

    it('409 BARCODE_TAKEN for a code (or its GTIN twin) on another product', async () => {
      await ok(
        a.patch(
          `/products/${fx.piece.id}`,
          { barcodes: [{ code: '036000291452', unit: 'UNIT', size: '2' }] },
          fx.owner,
        ),
      );
      for (const code of ['036000291452', '0036000291452']) {
        const res = await a.patch(
          `/products/${fx.packed.id}`,
          { barcodes: [{ code, unit: 'PACK' }] },
          fx.owner,
        );
        expectProblem(res, 409, 'BARCODE_TAKEN');
        expect(res.body.errors).toEqual([{ code: '036000291452', productId: fx.piece.id }]);
      }
      // O'sha tovarning o'zida qayta saqlash — xato emas.
      await ok(
        a.patch(
          `/products/${fx.piece.id}`,
          { barcodes: [{ code: '036000291452', unit: 'UNIT', size: '2' }] },
          fx.owner,
        ),
      );
      // Boshqa kompaniyada shu kod bo'sh.
      const other = await setupFixture(ctx, await ownerSession(ctx));
      await ok(
        a.patch(
          `/products/${other.piece.id}`,
          { barcodes: [{ code: '036000291452', unit: 'UNIT', size: '2' }] },
          other.owner,
        ),
      );
    });

    it('looks up a product by barcode (exact, GTIN twins) with stock', async () => {
      await ok(
        a.patch(
          `/products/${fx.packed.id}`,
          {
            barcodes: [
              { code: '5901234123457', unit: 'PACK' },
              { code: '04252614', unit: 'UNIT', size: '40' },
            ],
          },
          fx.owner,
        ),
      );
      await ok(
        a.doc(
          '/purchases',
          {
            supplierId: fx.supplier.id,
            locationId: fx.warehouse.id,
            currency: 'UZS',
            lines: [
              { productId: fx.packed.id, mode: 'FULL_PACK', quantity: 2, unitPrice: '120000.00' },
            ],
          },
          fx.owner,
        ),
        201,
      );

      const pack = await ok(a.get('/products/barcode/5901234123457', fx.owner));
      expect(pack.match).toEqual({ code: '5901234123457', unit: 'PACK', size: '' });
      expect(pack.product).toMatchObject({ id: fx.packed.id, stockUnits: 30 });

      // UPC-E kod UPC-A ko'rinishida skanerlansa ham topiladi.
      const unit = await ok(a.get('/products/barcode/042100005264', fx.owner));
      expect(unit.match).toEqual({ code: '04252614', unit: 'UNIT', size: '40' });

      // iOS UPC-A ni EAN-13 qilib beradi.
      const piece = await ok(a.get('/products/barcode/0036000291452', fx.owner));
      expect(piece.product.id).toBe(fx.piece.id);
      expect(piece.match.size).toBe('2');

      expectProblem(await a.get('/products/barcode/4006381333931', fx.owner), 404, 'NOT_FOUND');
      expectProblem(await a.get('/products/barcode/123', fx.owner), 400, 'VALIDATION');
      // Boshqa kompaniya ko'rmaydi.
      const stranger = await ownerSession(ctx);
      expectProblem(await a.get('/products/barcode/5901234123457', stranger), 404, 'NOT_FOUND');
    });

    it('product and stock searches match barcodes exactly', async () => {
      const list = await ok(a.get('/products?q=5901234123457', fx.owner));
      expect(list.items.map((p: { id: string }) => p.id)).toEqual([fx.packed.id]);
      const partial = await ok(a.get('/products?q=590123412', fx.owner));
      expect(partial.items).toEqual([]);
      const stock = await ok(a.get('/stock?q=5901234123457', fx.owner));
      expect(stock.items.map((r: { productId: string }) => r.productId)).toEqual([fx.packed.id]);
    });

    it('catalog.view is enough for lookup; catalog.manage to set barcodes', async () => {
      const viewer = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, {
          companyId: fx.owner.companyId,
          permissions: ['catalog.view'],
        }),
      );
      await ok(a.get('/products/barcode/5901234123457', viewer));
      expectProblem(
        await a.patch(`/products/${fx.packed.id}`, { barcodes: [] }, viewer),
        403,
        'FORBIDDEN',
      );
      const nobody = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, {
          companyId: fx.owner.companyId,
          permissions: ['sale.view'],
        }),
      );
      expectProblem(await a.get('/products/barcode/5901234123457', nobody), 403, 'FORBIDDEN');
    });

    it('switching a product to PIECE drops PACK barcodes', async () => {
      const cat = await ok(a.post('/categories', { name: 'Almashuvchi' }, fx.owner), 201);
      const p = await ok(
        a.post(
          '/products',
          {
            categoryId: cat.id,
            packConfigId: fx.packed.packConfigId,
            article: 'SW-1',
            name: 'Almashuvchi',
            unitKind: 'PACKED',
            barcodes: [
              { code: 'SW-PACK', unit: 'PACK' },
              { code: 'SW-40', unit: 'UNIT', size: '40' },
            ],
          },
          fx.owner,
        ),
        201,
      );
      const piece = await ok(a.patch(`/products/${p.id}`, { unitKind: 'PIECE' }, fx.owner));
      expect(piece.barcodes).toEqual([{ code: 'SW-40', unit: 'UNIT', size: '40' }]);
    });
  });

  // ───────────────────────────── push ─────────────────────────────

  describe('push devices', () => {
    const TOKEN = 'ExponentPushToken[abc-123_X]';
    let owner: LoggedIn;
    beforeAll(async () => {
      owner = await ownerSession(ctx);
    });

    const register = (who: LoggedIn, body: object) =>
      ctx.http().post(`${API}/me/push-devices`).set(who.auth).send(body);
    const unregister = (who: LoggedIn, token: string) =>
      ctx
        .http()
        .delete(`${API}/me/push-devices/${encodeURIComponent(token)}`)
        .set(who.auth);

    it('registers idempotently (upsert by token)', async () => {
      const first = await ok(
        register(owner, { expoPushToken: TOKEN, platform: 'android', locale: 'UZ_LATN' }),
      );
      expect(first).toMatchObject({ expoPushToken: TOKEN, platform: 'android', locale: 'UZ_LATN' });
      const again = await ok(
        register(owner, { expoPushToken: TOKEN, platform: 'android', locale: 'UZ_CYRL' }),
      );
      expect(again.id).toBe(first.id);
      expect(again.locale).toBe('UZ_CYRL');
      expect(await ctx.prisma.pushDevice.count({ where: { expoPushToken: TOKEN } })).toBe(1);
    });

    it('validates input and requires authentication', async () => {
      expectProblem(
        await ctx
          .http()
          .post(`${API}/me/push-devices`)
          .send({ expoPushToken: TOKEN, platform: 'ios' }),
        401,
        'UNAUTHENTICATED',
      );
      for (const body of [
        { expoPushToken: 'not-a-token', platform: 'ios' },
        { expoPushToken: TOKEN, platform: 'web' },
        { expoPushToken: TOKEN, platform: 'ios', locale: 'RU' },
        { expoPushToken: TOKEN, platform: 'ios', extra: 1 },
      ]) {
        expectProblem(await register(owner, body), 400, 'VALIDATION');
      }
    });

    it('moves a token to the user who registers it last; re-enables a disabled device', async () => {
      const colleague = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, { companyId: owner.companyId }),
      );
      await ctx.prisma.pushDevice.updateMany({
        where: { expoPushToken: TOKEN },
        data: { disabledAt: new Date() },
      });
      await ok(register(colleague, { expoPushToken: TOKEN, platform: 'ios' }));
      const row = await ctx.prisma.pushDevice.findUniqueOrThrow({
        where: { expoPushToken: TOKEN },
      });
      expect(row).toMatchObject({ userId: colleague.userId, platform: 'ios', disabledAt: null });

      // Begona foydalanuvchi o'chira olmaydi (204, lekin yozuv qoladi).
      await unregister(owner, TOKEN).expect(204);
      expect(await ctx.prisma.pushDevice.count({ where: { expoPushToken: TOKEN } })).toBe(1);
      await unregister(colleague, TOKEN).expect(204);
      expect(await ctx.prisma.pushDevice.count({ where: { expoPushToken: TOKEN } })).toBe(0);
      await unregister(colleague, TOKEN).expect(204);
    });

    it('daily notifications are pushed to devices of users with notification.view', async () => {
      const fx = await setupFixture(ctx, await ownerSession(ctx));
      const cyrl = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, { companyId: fx.owner.companyId }),
      );
      await ctx.prisma.user.update({ where: { id: cyrl.userId }, data: { locale: 'UZ_CYRL' } });
      const noPerm = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, {
          companyId: fx.owner.companyId,
          permissions: ['sale.view'],
        }),
      );
      await ok(register(fx.owner, { expoPushToken: 'ExponentPushToken[owner]', platform: 'ios' }));
      await ok(register(cyrl, { expoPushToken: 'ExponentPushToken[cyrl]', platform: 'android' }));
      await ok(register(noPerm, { expoPushToken: 'ExponentPushToken[noperm]', platform: 'ios' }));
      await ok(register(cyrl, { expoPushToken: 'ExponentPushToken[dead]', platform: 'android' }));
      // 1 qadoq = 15 juft < minStock 20 → kam qoldiq.
      await ok(
        a.doc(
          '/purchases',
          {
            supplierId: fx.supplier.id,
            locationId: fx.warehouse.id,
            currency: 'UZS',
            lines: [
              { productId: fx.packed.id, mode: 'FULL_PACK', quantity: 1, unitPrice: '120000.00' },
            ],
          },
          fx.owner,
        ),
        201,
      );

      const push = ctx.app.get(PushService);
      const sent: ExpoMessage[] = [];
      const realFetch = global.fetch;
      const fetchMock = jest.fn((url: string, init: RequestInit) => {
        expect(url).toBe(EXPO_SEND_URL);
        const body = JSON.parse(String(init.body)) as ExpoMessage[];
        sent.push(...body);
        const data = body.map((m) =>
          m.to === 'ExponentPushToken[dead]'
            ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
            : { status: 'ok', id: `t-${m.to}` },
        );
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ data }) });
      });
      global.fetch = fetchMock as unknown as typeof fetch;
      try {
        // O'chiq bo'lsa — hech narsa yuborilmaydi.
        push.configure({ enabled: false });
        const svc = ctx.app.get(NotificationsService);
        const send = jest.spyOn(push, 'sendForNotifications');
        expect(await svc.generateFor(fx.owner.companyId, today)).toBe(1);
        expect(fetchMock).not.toHaveBeenCalled();

        push.configure({ enabled: true });
        const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000)
          .toISOString()
          .slice(0, 10);
        const created = await svc.generateFor(fx.owner.companyId, tomorrow);
        expect(created).toBeGreaterThanOrEqual(1);
        // Navbatga qo'yilgan yuborish tugashini kutamiz.
        const results = await Promise.all(send.mock.results.map((r) => r.value));
        expect(results.length).toBe(1);
        expect(results[0]).toMatchObject({ disabled: 1 });

        const low = sent.filter((m) => (m.data as { type: string }).type === 'LOW_STOCK');
        expect(low.map((m) => [m.to, m.title]).sort()).toEqual([
          ['ExponentPushToken[cyrl]', 'Кам қолдиқ'],
          ['ExponentPushToken[dead]', 'Кам қолдиқ'],
          ['ExponentPushToken[owner]', 'Kam qoldiq'],
        ]);
        expect(low[0]!.data).toMatchObject({
          route: {
            screen: 'ProductStock',
            params: { productId: fx.packed.id, locationId: fx.warehouse.id },
          },
        });
        expect(sent.some((m) => m.to === 'ExponentPushToken[noperm]')).toBe(false);
        const dead = await ctx.prisma.pushDevice.findUniqueOrThrow({
          where: { expoPushToken: 'ExponentPushToken[dead]' },
        });
        expect(dead.disabledAt).not.toBeNull();
      } finally {
        global.fetch = realFetch;
        push.configure({ enabled: false });
        jest.restoreAllMocks();
      }
    });
  });
});
