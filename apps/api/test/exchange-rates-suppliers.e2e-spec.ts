import { CbuRate, CbuRateClient } from '../src/exchange-rates/cbu-rate.client';
import { ExchangeRateService } from '../src/exchange-rates/exchange-rate.service';
import { tashkentDate } from '../src/common/time/tashkent';
import {
  createApp,
  createCompanyWithUser,
  expectProblem,
  LoggedIn,
  login,
  ownerSession,
  TestContext,
} from './helpers';
import { api, seedRate, setupFixture } from './warehouse-fixtures';

class FakeCbu implements CbuRateClient {
  next: CbuRate | Error = new Error('not set');
  calls: string[] = [];
  fetchUsdRate(date: string): Promise<CbuRate> {
    this.calls.push(date);
    return this.next instanceof Error ? Promise.reject(this.next) : Promise.resolve(this.next);
  }
}

describe('Exchange rates & suppliers (e2e)', () => {
  let ctx: TestContext;
  let owner: LoggedIn;
  const cbu = new FakeCbu();

  beforeAll(async () => {
    ctx = await createApp({ cbuClient: cbu });
    owner = await ownerSession(ctx);
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  describe('exchange rates (FR-HIS-01..03)', () => {
    it('no rate at all → 409 RATE_UNAVAILABLE for /latest and for documents', async () => {
      const a = api(ctx);
      expectProblem(await a.get('/exchange-rates/latest', owner), 409, 'RATE_UNAVAILABLE');

      const fx = await setupFixture(ctx, owner);
      const res = await a.doc(
        '/purchases',
        {
          supplierId: fx.supplier.id,
          locationId: fx.warehouse.id,
          currency: 'UZS',
          lines: [
            { productId: fx.packed.id, mode: 'FULL_PACK', quantity: 1, unitPrice: '1000.00' },
          ],
        },
        owner,
      );
      expectProblem(res, 409, 'RATE_UNAVAILABLE');
      expect(await ctx.prisma.document.count()).toBe(0);
    });

    it('requires authentication', async () => {
      expectProblem(await ctx.http().get('/api/v1/exchange-rates/latest'), 401, 'UNAUTHENTICATED');
    });

    it("refresh stores today's CBU rate → latest is fresh", async () => {
      const today = tashkentDate();
      cbu.next = { date: today, currency: 'USD', rate: '12850.42' };
      const service = ctx.app.get(ExchangeRateService);
      expect(await service.refresh()).toBe(true);
      expect(cbu.calls).toContain(today);

      const res = await api(ctx).get('/exchange-rates/latest', owner).expect(200);
      expect(res.body).toEqual({
        date: today,
        currency: 'USD',
        rate: '12850.4200',
        isStale: false,
      });

      // Qayta olish — bir kun uchun bitta yozuv, kurs yangilanadi.
      cbu.next = { date: today, currency: 'USD', rate: '12851.00' };
      await service.refresh();
      const rows = await ctx.prisma.exchangeRate.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0].rate.toFixed(4)).toBe('12851.0000');
    });

    it('fetch failure is logged, never thrown; the last rate is used and flagged stale', async () => {
      await ctx.prisma.exchangeRate.deleteMany();
      await seedRate(ctx.prisma, '2026-01-05', '12700.5');
      cbu.next = new Error('CBU down');
      const service = ctx.app.get(ExchangeRateService);
      await expect(service.refresh()).resolves.toBe(false);

      const res = await api(ctx).get('/exchange-rates/latest', owner).expect(200);
      expect(res.body).toEqual({
        date: '2026-01-05',
        currency: 'USD',
        rate: '12700.5000',
        isStale: true,
      });
    });

    it('a document stores the rate of its own day (latest rate on or before documentDate)', async () => {
      await ctx.prisma.exchangeRate.deleteMany();
      await seedRate(ctx.prisma, '2026-03-01', '12000');
      await seedRate(ctx.prisma, '2026-03-10', '12500');
      await seedRate(ctx.prisma, tashkentDate(), '13000');
      const fx = await setupFixture(ctx, owner);
      const purchase = (documentDate: string) =>
        api(ctx)
          .doc(
            '/purchases',
            {
              supplierId: fx.supplier.id,
              locationId: fx.warehouse.id,
              currency: 'USD',
              documentDate,
              lines: [
                { productId: fx.packed.id, mode: 'FULL_PACK', quantity: 1, unitPrice: '10.00' },
              ],
              payments: [{ method: 'CASH', currency: 'USD', amount: '10.00' }],
            },
            owner,
          )
          .expect(201);
      expect((await purchase('2026-03-05T10:00:00+05:00')).body.rate).toBe('12000.0000');
      expect((await purchase('2026-03-10T08:00:00+05:00')).body.rate).toBe('12500.0000');
      const before = await api(ctx).doc(
        '/purchases',
        {
          supplierId: fx.supplier.id,
          locationId: fx.warehouse.id,
          currency: 'USD',
          documentDate: '2026-02-01',
          lines: [{ productId: fx.packed.id, mode: 'FULL_PACK', quantity: 1, unitPrice: '10.00' }],
        },
        owner,
      );
      expectProblem(before, 409, 'RATE_UNAVAILABLE');
    });
  });

  describe('suppliers', () => {
    it('create, get with balances, list with q, patch + audit', async () => {
      const a = api(ctx);
      const created = await a
        .post(
          '/suppliers',
          { name: '  Ali Optom  ', phone: '+998901112233', note: 'Qo`qon' },
          owner,
        )
        .expect(201);
      expect(created.body).toEqual({
        id: expect.any(String),
        name: 'Ali Optom',
        phone: '+998901112233',
        note: 'Qo`qon',
        isActive: true,
        createdAt: expect.any(String),
        balances: [],
      });
      await a.post('/suppliers', { name: 'Vali Savdo' }, owner).expect(201);

      const byName = await a.get('/suppliers?q=optom', owner).expect(200);
      expect(byName.body.items.map((s: { name: string }) => s.name)).toEqual(['Ali Optom']);
      const byPhone = await a.get('/suppliers?q=1112233', owner).expect(200);
      expect(byPhone.body.items).toHaveLength(1);

      const page1 = await a.get('/suppliers?limit=1', owner).expect(200);
      expect(page1.body.items).toHaveLength(1);
      expect(page1.body.nextCursor).toEqual(expect.any(String));

      const patched = await a
        .patch(`/suppliers/${created.body.id}`, { isActive: false, note: null }, owner)
        .expect(200);
      expect(patched.body).toMatchObject({ isActive: false, note: null });

      const audit = await ctx.prisma.auditLog.findMany({
        where: { entityId: created.body.id },
        orderBy: { createdAt: 'asc' },
      });
      expect(audit.map((x) => x.action)).toEqual(['supplier.create', 'supplier.update']);
    });

    it('PHONE_DUPLICATE_WARNING unless confirmDuplicate: true', async () => {
      const a = api(ctx);
      const first = await a
        .post('/suppliers', { name: 'A', phone: '+998907770000' }, owner)
        .expect(201);
      const dup = await a.post('/suppliers', { name: 'B', phone: '+998907770000' }, owner);
      expectProblem(dup, 409, 'PHONE_DUPLICATE_WARNING');
      expect(dup.body.errors[0]).toMatchObject({ field: 'phone', supplierId: first.body.id });

      await a
        .post('/suppliers', { name: 'B', phone: '+998907770000', confirmDuplicate: true }, owner)
        .expect(201);

      const other = await a
        .post('/suppliers', { name: 'C', phone: '+998907770001' }, owner)
        .expect(201);
      expectProblem(
        await a.patch(`/suppliers/${other.body.id}`, { phone: '+998907770000' }, owner),
        409,
        'PHONE_DUPLICATE_WARNING',
      );
      await a
        .patch(
          `/suppliers/${other.body.id}`,
          { phone: '+998907770000', confirmDuplicate: true },
          owner,
        )
        .expect(200);

      // Boshqa kompaniyada bu telefon band emas.
      const otherCompany = await ownerSession(ctx);
      await a.post('/suppliers', { name: 'D', phone: '+998907770000' }, otherCompany).expect(201);
    });

    it('validates input and permissions; other company → 404', async () => {
      const a = api(ctx);
      expectProblem(
        await a.post('/suppliers', { name: 'X', phone: '123' }, owner),
        400,
        'VALIDATION',
      );
      expectProblem(await a.post('/suppliers', { name: 'X', foo: 1 }, owner), 400, 'VALIDATION');

      const viewer = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, {
          companyId: owner.companyId,
          permissions: ['supplier.view'],
        }),
      );
      await a.get('/suppliers', viewer).expect(200);
      expectProblem(await a.post('/suppliers', { name: 'X' }, viewer), 403, 'FORBIDDEN');

      const s = await a.post('/suppliers', { name: 'Tenant' }, owner).expect(201);
      const other = await ownerSession(ctx);
      expectProblem(await a.get(`/suppliers/${s.body.id}`, other), 404, 'NOT_FOUND');
      expectProblem(
        await a.patch(`/suppliers/${s.body.id}`, { name: 'H' }, other),
        404,
        'NOT_FOUND',
      );
      expect((await a.get('/suppliers', other).expect(200)).body.items).toEqual([]);
    });
  });
});
