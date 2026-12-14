import { randomUUID } from 'node:crypto';
import { PermissionCode } from '../src/auth/permissions';
import { IdempotencyService } from '../src/common/idempotency/idempotency.service';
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
import { api, Fixture, seedRate, setupFixture } from './warehouse-fixtures';

/** Doimiy Idempotency-Key (ADR-019 qoida 5, Sprint 3) va minimal mijozlar moduli (FR-MIJ-01). */
describe('Idempotency + customers (e2e)', () => {
  let ctx: TestContext;
  let a: ReturnType<typeof api>;

  beforeAll(async () => {
    ctx = await createApp();
    a = api(ctx);
    await seedRate(ctx.prisma, '2020-01-01', '12000');
    await seedRate(ctx.prisma, tashkentDate(), '12800');
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  const purchaseBody = (fx: Fixture, quantity = 1) => ({
    supplierId: fx.supplier.id,
    locationId: fx.warehouse.id,
    currency: 'UZS',
    lines: [{ productId: fx.piece.id, mode: 'PIECE', size: '2', quantity, unitPrice: '1000.00' }],
  });

  const purchases = (fx: Fixture) =>
    ctx.prisma.document.count({ where: { companyId: fx.owner.companyId, type: 'PURCHASE' } });

  async function colleague(fx: Fixture, permissions?: PermissionCode[]): Promise<LoggedIn> {
    return login(
      ctx,
      await createCompanyWithUser(ctx.prisma, { companyId: fx.owner.companyId, permissions }),
    );
  }

  describe('Idempotency-Key', () => {
    it('stores the response with the document in the database; retry returns it', async () => {
      const fx = await setupFixture(ctx, await ownerSession(ctx));
      const key = randomUUID();
      const first = await a.doc('/purchases', purchaseBody(fx), fx.owner, key).expect(201);
      const record = await ctx.prisma.idempotencyRecord.findFirstOrThrow({ where: { key } });
      expect(record).toMatchObject({
        companyId: fx.owner.companyId,
        userId: fx.owner.userId,
        method: 'POST',
        route: '/api/v1/purchases',
        responseStatus: 201,
        documentId: first.body.id,
      });
      expect(record.expiresAt.getTime() - record.createdAt.getTime()).toBe(24 * 3600 * 1000);
      const again = await a.doc('/purchases', purchaseBody(fx), fx.owner, key).expect(201);
      expect(again.body).toEqual(first.body);
      expect(await purchases(fx)).toBe(1);
    });

    it('same key + same endpoint + different body → 409 IDEMPOTENCY_KEY_REUSED', async () => {
      const fx = await setupFixture(ctx, await ownerSession(ctx));
      const key = randomUUID();
      await a.doc('/purchases', purchaseBody(fx, 1), fx.owner, key).expect(201);
      const res = await a.doc('/purchases', purchaseBody(fx, 2), fx.owner, key);
      expectProblem(res, 409, 'IDEMPOTENCY_KEY_REUSED');
      expect(await purchases(fx)).toBe(1);
    });

    it('keys are scoped per endpoint and per user', async () => {
      const fx = await setupFixture(ctx, await ownerSession(ctx));
      const key = randomUUID();
      const purchase = await a.doc('/purchases', purchaseBody(fx), fx.owner, key).expect(201);
      // Boshqa endpoint, shu kalit — yangi hujjat (Sprint 2 cheklovi tuzatildi).
      const writeOff = await a
        .doc(
          '/write-offs',
          {
            locationId: fx.warehouse.id,
            writeOffReason: 'DAMAGED',
            lines: [{ productId: fx.piece.id, mode: 'PIECE', size: '2', quantity: 1 }],
          },
          fx.owner,
          key,
        )
        .expect(201);
      expect(writeOff.body.id).not.toBe(purchase.body.id);
      // Yo'l parametri farq qiladi, shablon bir xil: tana xeshi parametrlarni ham o'z ichiga oladi.
      const cancel = await a
        .doc(`/documents/${writeOff.body.id}/cancel`, { note: 'x' }, fx.owner, key)
        .expect(201);
      expect(cancel.body.type).toBe('REVERSAL');
      const otherCancel = await a.doc(
        `/documents/${purchase.body.id}/cancel`,
        { note: 'x' },
        fx.owner,
        key,
      );
      expectProblem(otherCancel, 409, 'IDEMPOTENCY_KEY_REUSED');
      // Boshqa foydalanuvchi, shu kalit — alohida.
      const mate = await colleague(fx);
      await a.doc('/purchases', purchaseBody(fx), mate, key).expect(201);
      expect(await purchases(fx)).toBe(2);
    });

    it('concurrent requests with the same key create exactly one document', async () => {
      const fx = await setupFixture(ctx, await ownerSession(ctx));
      for (let round = 0; round < 3; round++) {
        const key = randomUUID();
        const results = await Promise.all(
          Array.from({ length: 5 }, () => a.doc('/purchases', purchaseBody(fx), fx.owner, key)),
        );
        expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
        expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
      }
      expect(await purchases(fx)).toBe(3);
      expect(await ctx.prisma.idempotencyRecord.count({ where: { userId: fx.owner.userId } })).toBe(
        3,
      );
    });

    it('a failed request stores nothing — the same key can be retried after the cause is fixed', async () => {
      const fx = await setupFixture(ctx, await ownerSession(ctx));
      const key = randomUUID();
      const body = {
        locationId: fx.warehouse.id,
        writeOffReason: 'DAMAGED',
        lines: [{ productId: fx.piece.id, mode: 'PIECE', size: '2', quantity: 1 }],
      };
      expectProblem(await a.doc('/write-offs', body, fx.owner, key), 409, 'STOCK_INSUFFICIENT');
      expect(await ctx.prisma.idempotencyRecord.count({ where: { key } })).toBe(0);
      await a.doc('/purchases', purchaseBody(fx), fx.owner).expect(201);
      await a.doc('/write-offs', body, fx.owner, key).expect(201);
    });

    it('records expire after 24h: an expired key is reusable and purged by the cleanup', async () => {
      const fx = await setupFixture(ctx, await ownerSession(ctx));
      const key = randomUUID();
      const first = await a.doc('/purchases', purchaseBody(fx), fx.owner, key).expect(201);
      await ctx.prisma.idempotencyRecord.updateMany({
        where: { key },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      // Muddati o'tgan: boshqa tana ham 409 emas, yangi hujjat yaratiladi.
      const second = await a.doc('/purchases', purchaseBody(fx, 3), fx.owner, key).expect(201);
      expect(second.body.id).not.toBe(first.body.id);
      const rec = await ctx.prisma.idempotencyRecord.findFirstOrThrow({ where: { key } });
      expect(rec.documentId).toBe(second.body.id);
      expect(rec.expiresAt.getTime()).toBeGreaterThan(Date.now());

      await ctx.prisma.idempotencyRecord.updateMany({
        where: { key },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      const purged = await ctx.app.get(IdempotencyService).purgeExpired();
      expect(purged).toBeGreaterThanOrEqual(1);
      expect(await ctx.prisma.idempotencyRecord.count({ where: { key } })).toBe(0);
    });

    it('header missing or too long → 400', async () => {
      const fx = await setupFixture(ctx, await ownerSession(ctx));
      expectProblem(await a.doc('/purchases', purchaseBody(fx), fx.owner, null), 400, 'VALIDATION');
      expectProblem(
        await a.doc('/purchases', purchaseBody(fx), fx.owner, 'k'.repeat(256)),
        400,
        'VALIDATION',
      );
    });
  });

  describe('customers', () => {
    it('create, get with balances, update, audit', async () => {
      const owner = await ownerSession(ctx);
      const created = await a
        .post(
          '/customers',
          { name: '  Anvar aka ', phone: '+998901112233', type: 'WHOLESALE', defaultDueDays: 15 },
          owner,
        )
        .expect(201);
      expect(created.body).toEqual({
        id: expect.any(String),
        name: 'Anvar aka',
        phone: '+998901112233',
        type: 'WHOLESALE',
        note: null,
        smsMode: expect.any(String),
        defaultDueDays: 15,
        isActive: true,
        createdAt: expect.any(String),
        balances: [],
      });
      const got = await a.get(`/customers/${created.body.id}`, owner).expect(200);
      expect(got.body).toMatchObject({ id: created.body.id, balances: [] });
      const upd = await a
        .patch(
          `/customers/${created.body.id}`,
          { note: 'Bozor, 12-qator', defaultDueDays: null },
          owner,
        )
        .expect(200);
      expect(upd.body).toMatchObject({ note: 'Bozor, 12-qator', defaultDueDays: null });
      const audit = await ctx.prisma.auditLog.findMany({
        where: { companyId: owner.companyId, entityId: created.body.id },
        orderBy: { createdAt: 'asc' },
      });
      expect(audit.map((x) => x.action)).toEqual(['customer.create', 'customer.update']);
    });

    it('PHONE_DUPLICATE_WARNING unless confirmDuplicate: true', async () => {
      const owner = await ownerSession(ctx);
      const first = await a
        .post('/customers', { name: 'A', phone: '+998907771111', type: 'RETAIL' }, owner)
        .expect(201);
      const dup = await a.post(
        '/customers',
        { name: 'B', phone: '+998907771111', type: 'RETAIL' },
        owner,
      );
      expectProblem(dup, 409, 'PHONE_DUPLICATE_WARNING');
      expect(dup.body.errors[0]).toMatchObject({ field: 'phone', customerId: first.body.id });
      await a
        .post(
          '/customers',
          { name: 'B', phone: '+998907771111', type: 'RETAIL', confirmDuplicate: true },
          owner,
        )
        .expect(201);
      const other = await a
        .post('/customers', { name: 'C', phone: '+998907771112', type: 'RETAIL' }, owner)
        .expect(201);
      expectProblem(
        await a.patch(`/customers/${other.body.id}`, { phone: '+998907771111' }, owner),
        409,
        'PHONE_DUPLICATE_WARNING',
      );
      await a
        .patch(
          `/customers/${other.body.id}`,
          { phone: '+998907771111', confirmDuplicate: true },
          owner,
        )
        .expect(200);
      // Boshqa kompaniyada band emas.
      await a
        .post(
          '/customers',
          { name: 'D', phone: '+998907771111', type: 'RETAIL' },
          await ownerSession(ctx),
        )
        .expect(201);
    });

    it('list: search by name or phone, filter by type, cursor pagination', async () => {
      const owner = await ownerSession(ctx);
      for (const [name, phone, type] of [
        ['Bobur', '+998901000001', 'WHOLESALE'],
        ['Akmal', '+998901000002', 'RETAIL'],
        ['Botir', '+998935550003', 'WHOLESALE'],
      ]) {
        await a.post('/customers', { name, phone, type }, owner).expect(201);
      }
      const page1 = await a.get('/customers?limit=2', owner).expect(200);
      expect(page1.body.items.map((c: { name: string }) => c.name)).toEqual(['Akmal', 'Bobur']);
      const page2 = await a
        .get(`/customers?limit=2&cursor=${page1.body.nextCursor}`, owner)
        .expect(200);
      expect(page2.body).toEqual({
        items: [expect.objectContaining({ name: 'Botir' })],
        nextCursor: null,
      });
      const names = async (q: string) =>
        (await a.get(`/customers?${q}`, owner).expect(200)).body.items.map(
          (c: { name: string }) => c.name,
        );
      expect(await names('q=bo')).toEqual(['Bobur', 'Botir']);
      expect(await names('q=93555')).toEqual(['Botir']);
      expect(await names('type=RETAIL')).toEqual(['Akmal']);
    });

    it('validates input and permissions; other company → 404', async () => {
      const owner = await ownerSession(ctx);
      expectProblem(await a.post('/customers', { name: 'X' }, owner), 400, 'VALIDATION');
      expectProblem(
        await a.post('/customers', { name: 'X', type: 'RETAIL', phone: '901112233' }, owner),
        400,
        'VALIDATION',
      );
      const c = await a.post('/customers', { name: 'X', type: 'RETAIL' }, owner).expect(201);
      const viewer = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, {
          companyId: owner.companyId,
          permissions: ['customer.view'],
        }),
      );
      await a.get(`/customers/${c.body.id}`, viewer).expect(200);
      expectProblem(
        await a.post('/customers', { name: 'Y', type: 'RETAIL' }, viewer),
        403,
        'FORBIDDEN',
      );
      expectProblem(
        await a.patch(`/customers/${c.body.id}`, { name: 'Z' }, viewer),
        403,
        'FORBIDDEN',
      );
      const stranger = await ownerSession(ctx);
      expectProblem(await a.get(`/customers/${c.body.id}`, stranger), 404, 'NOT_FOUND');
      expectProblem(
        await a.patch(`/customers/${c.body.id}`, { name: 'Z' }, stranger),
        404,
        'NOT_FOUND',
      );
    });
  });
});
