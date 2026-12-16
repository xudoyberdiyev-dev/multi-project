import { tashkentDate, tashkentYear } from '../src/common/time/tashkent';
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

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

describe('Documents journal & cancellation (e2e)', () => {
  let ctx: TestContext;
  let a: ReturnType<typeof api>;
  const year = tashkentYear();

  beforeAll(async () => {
    ctx = await createApp();
    a = api(ctx);
    await seedRate(ctx.prisma, '2020-01-01', '12000');
    await seedRate(ctx.prisma, tashkentDate(), '12800');
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  const fixture = async (): Promise<Fixture> => setupFixture(ctx, await ownerSession(ctx));

  async function purchase(fx: Fixture, extra: Record<string, unknown> = {}, line = {}) {
    const res = await a.doc(
      '/purchases',
      {
        supplierId: fx.supplier.id,
        locationId: fx.warehouse.id,
        currency: 'UZS',
        lines: [
          {
            productId: fx.packed.id,
            mode: 'FULL_PACK',
            quantity: 3,
            unitPrice: '100000.00',
            ...line,
          },
        ],
        ...extra,
      },
      fx.owner,
    );
    if (res.status !== 201) throw new Error(`purchase: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body;
  }

  const cancel = (id: string, who: LoggedIn, note = 'Xato kiritilgan', key?: string | null) =>
    a.doc(`/documents/${id}/cancel`, { note }, who, key === undefined ? undefined : key);

  const stockOf = async (fx: Fixture, productId: string, locationId: string) =>
    (await a.get(`/stock/products/${productId}?locationId=${locationId}`, fx.owner).expect(200))
      .body;

  describe('GET /documents', () => {
    it('lists newest first with filters and cursor; detail strips cost without cost.view', async () => {
      const fx = await fixture();
      const older = await purchase(fx, { documentDate: daysAgo(10) });
      const newer = await purchase(fx, { documentDate: daysAgo(2) });
      const open = await a
        .doc(
          '/pack-openings',
          { locationId: fx.warehouse.id, productId: fx.packed.id, count: 1 },
          fx.owner,
        )
        .expect(201);
      const otherSupplier = await a.post('/suppliers', { name: 'Boshqa' }, fx.owner).expect(201);
      const third = await purchase(fx, {
        supplierId: otherSupplier.body.id,
        documentDate: daysAgo(1),
      });

      const all = await a.get('/documents', fx.owner).expect(200);
      expect(all.body.items.map((d: { id: string }) => d.id)).toEqual([
        open.body.id,
        third.id,
        newer.id,
        older.id,
      ]);
      expect(all.body.items[1]).toEqual({
        id: third.id,
        type: 'PURCHASE',
        number: `KR-${year}-000003`,
        status: 'POSTED',
        documentDate: expect.any(String),
        customerId: null,
        supplierId: otherSupplier.body.id,
        currency: 'UZS',
        total: '300000.00',
      });

      const purchases = await a.get('/documents?type=PURCHASE', fx.owner).expect(200);
      expect(purchases.body.items).toHaveLength(3);
      const bySupplier = await a
        .get(`/documents?supplierId=${fx.supplier.id}`, fx.owner)
        .expect(200);
      expect(bySupplier.body.items.map((d: { id: string }) => d.id)).toEqual([newer.id, older.id]);
      const from = tashkentDate(new Date(Date.now() - 3 * 86_400_000));
      const to = tashkentDate(new Date(Date.now() - 2 * 86_400_000));
      const range = await a.get(`/documents?from=${from}&to=${to}`, fx.owner).expect(200);
      expect(range.body.items.map((d: { id: string }) => d.id)).toEqual([newer.id]);
      expectProblem(await a.get('/documents?from=2026-1-1', fx.owner), 400, 'VALIDATION');
      expectProblem(await a.get('/documents?type=SOMETHING', fx.owner), 400, 'VALIDATION');

      const p1 = await a.get('/documents?limit=3', fx.owner).expect(200);
      expect(p1.body.items).toHaveLength(3);
      const p2 = await a
        .get(`/documents?limit=3&cursor=${p1.body.nextCursor}`, fx.owner)
        .expect(200);
      expect(p2.body.items.map((d: { id: string }) => d.id)).toEqual([older.id]);
      expect(p2.body.nextCursor).toBeNull();

      const full = await a.get(`/documents/${older.id}`, fx.owner).expect(200);
      expect(full.body).toMatchObject({ costTotal: '300000.00' });
      expect(full.body.lines[0].costAmount).toBe('300000.00');

      const viewer = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, {
          companyId: fx.owner.companyId,
          permissions: ['document.view'],
        }),
      );
      const stripped = await a.get(`/documents/${older.id}`, viewer).expect(200);
      expect(stripped.body).not.toHaveProperty('costTotal');
      expect(stripped.body.lines[0]).not.toHaveProperty('costAmount');
      expect(stripped.body.total).toBe('300000.00');
      expectProblem(await cancel(older.id, viewer), 403, 'FORBIDDEN');
    });

    it('tenant isolation: another company gets 404 and an empty journal', async () => {
      const fx = await fixture();
      const doc = await purchase(fx);
      const other = await ownerSession(ctx);
      expectProblem(await a.get(`/documents/${doc.id}`, other), 404, 'NOT_FOUND');
      expectProblem(await cancel(doc.id, other), 404, 'NOT_FOUND');
      expect((await a.get('/documents', other).expect(200)).body.items).toEqual([]);
      expectProblem(await a.get('/documents/not-a-uuid', fx.owner), 404, 'NOT_FOUND');
      // Hujjat o'zgarmagan.
      expect((await a.get(`/documents/${doc.id}`, fx.owner).expect(200)).body.status).toBe(
        'POSTED',
      );
    });
  });

  describe('POST /documents/{id}/cancel', () => {
    it('cancels a purchase: REVERSAL with reversed stock, payments and debt; then ALREADY_CANCELLED', async () => {
      const fx = await fixture();
      const doc = await purchase(fx, {
        payments: [{ method: 'CASH', currency: 'UZS', amount: '120000.00' }],
      });

      expectProblem(await cancel(doc.id, fx.owner, '   '), 400, 'VALIDATION');
      const noKey = await cancel(doc.id, fx.owner, 'x', null);
      expectProblem(noKey, 400, 'VALIDATION');

      const res = await cancel(doc.id, fx.owner, 'Xato kiritilgan', 'cancel-1').expect(201);
      expect(res.body).toMatchObject({
        type: 'REVERSAL',
        number: `BK-${year}-000001`,
        status: 'POSTED',
        reversalOfId: doc.id,
        relatedDocId: doc.id,
        supplierId: fx.supplier.id,
        currency: 'UZS',
        total: '-300000.00',
        costTotal: '-300000.00',
        note: 'Xato kiritilgan',
      });
      expect(res.body.lines).toEqual([
        expect.objectContaining({ quantity: -3, amount: '-300000.00', mode: 'FULL_PACK' }),
      ]);
      expect(res.body.payments).toEqual([
        expect.objectContaining({ method: 'CASH', amount: '120000.00' }),
      ]);

      // Qayta yuborish (shu kalit) — o'sha teskari hujjat.
      const replay = await cancel(doc.id, fx.owner, 'Xato kiritilgan', 'cancel-1').expect(201);
      expect(replay.body.id).toBe(res.body.id);

      const original = await a.get(`/documents/${doc.id}`, fx.owner).expect(200);
      expect(original.body).toMatchObject({ status: 'CANCELLED', reversedById: res.body.id });
      expect((await stockOf(fx, fx.packed.id, fx.warehouse.id)).fullPacks).toBe(0);
      const supplier = await a.get(`/suppliers/${fx.supplier.id}`, fx.owner).expect(200);
      expect(supplier.body.balances).toEqual([{ currency: 'UZS', debt: '0.00' }]);
      const moves = await ctx.prisma.stockMovement.findMany({ where: { documentId: res.body.id } });
      expect(moves.map((m) => [m.form, m.quantity, m.lineId])).toEqual([
        ['FULL_PACK', -3, res.body.lines[0].id],
      ]);
      const audit = await ctx.prisma.auditLog.findFirst({
        where: { action: 'document.cancel', entityId: doc.id },
      });
      expect(audit?.payload).toMatchObject({ reversalId: res.body.id, note: 'Xato kiritilgan' });

      expectProblem(await cancel(doc.id, fx.owner), 409, 'ALREADY_CANCELLED');
      expectProblem(await cancel(res.body.id, fx.owner), 409, 'ALREADY_CANCELLED');
      // Ombor qoldig'i 0 — jurnal saqlanadi, hujjatlar o'chirilmaydi.
      expect(await ctx.prisma.document.count({ where: { companyId: fx.owner.companyId } })).toBe(2);
    });

    it('purchase whose batch was used (pack opened) → BATCH_HAS_SALES; pack-open itself can be cancelled', async () => {
      const fx = await fixture();
      const doc = await purchase(fx, {}, { quantity: 2 });
      const opened = await a
        .doc(
          '/pack-openings',
          { locationId: fx.warehouse.id, productId: fx.packed.id, count: 2 },
          fx.owner,
        )
        .expect(201);
      expectProblem(await cancel(doc.id, fx.owner), 409, 'BATCH_HAS_SALES');

      const rev = await cancel(opened.body.id, fx.owner).expect(201);
      expect(rev.body.type).toBe('REVERSAL');
      const stock = await stockOf(fx, fx.packed.id, fx.warehouse.id);
      expect(stock).toMatchObject({ fullPacks: 2, openPacks: [] });
      const packs = await ctx.prisma.openPack.findMany({ where: { documentId: opened.body.id } });
      expect(packs.map((p) => p.status)).toEqual(['EMPTY', 'EMPTY']);
      // Partiyada boshqa hujjat harakatlari bor — kirim hali ham bekor qilinmaydi.
      expectProblem(await cancel(doc.id, fx.owner), 409, 'BATCH_HAS_SALES');
    });

    it('pack-open cancel needs intact open packs (else STOCK_INSUFFICIENT)', async () => {
      const fx = await fixture();
      await purchase(fx, {}, { quantity: 1 });
      const opened = await a
        .doc(
          '/pack-openings',
          { locationId: fx.warehouse.id, productId: fx.packed.id, count: 1 },
          fx.owner,
        )
        .expect(201);
      await a
        .doc(
          '/write-offs',
          {
            locationId: fx.warehouse.id,
            writeOffReason: 'DAMAGED',
            lines: [{ productId: fx.packed.id, mode: 'UNIT', size: '41', quantity: 2 }],
          },
          fx.owner,
        )
        .expect(201);
      const res = await cancel(opened.body.id, fx.owner);
      expectProblem(res, 409, 'STOCK_INSUFFICIENT');
      expect(res.body.errors).toEqual([
        { lineIndex: 0, productId: fx.packed.id, size: '41', requested: 5, available: 3 },
      ]);
      expect((await a.get(`/documents/${opened.body.id}`, fx.owner).expect(200)).body.status).toBe(
        'POSTED',
      );
    });

    it('cancels a transfer (stock returns to source); blocked if the destination no longer has it', async () => {
      const fx = await fixture();
      await purchase(fx, {}, { quantity: 3 });
      const t1 = await a
        .doc(
          '/transfers',
          {
            locationId: fx.warehouse.id,
            toLocationId: fx.store.id,
            lines: [{ productId: fx.packed.id, mode: 'FULL_PACK', quantity: 2 }],
          },
          fx.owner,
        )
        .expect(201);
      await cancel(t1.body.id, fx.owner).expect(201);
      expect((await stockOf(fx, fx.packed.id, fx.warehouse.id)).fullPacks).toBe(3);
      expect((await stockOf(fx, fx.packed.id, fx.store.id)).fullPacks).toBe(0);

      const t2 = await a
        .doc(
          '/transfers',
          {
            locationId: fx.warehouse.id,
            toLocationId: fx.store.id,
            lines: [{ productId: fx.packed.id, mode: 'FULL_PACK', quantity: 2 }],
          },
          fx.owner,
        )
        .expect(201);
      await a
        .doc(
          '/pack-openings',
          { locationId: fx.store.id, productId: fx.packed.id, count: 1 },
          fx.owner,
        )
        .expect(201);
      const blocked = await cancel(t2.body.id, fx.owner);
      expectProblem(blocked, 409, 'STOCK_INSUFFICIENT');
      expect(blocked.body.errors).toEqual([
        { lineIndex: 0, productId: fx.packed.id, size: '', requested: 2, available: 1 },
      ]);
    });

    it('cancels a write-off: stock comes back, an emptied open pack reopens', async () => {
      const fx = await fixture();
      await purchase(fx, {}, { quantity: 1 });
      await a
        .doc(
          '/pack-openings',
          { locationId: fx.warehouse.id, productId: fx.packed.id, count: 1 },
          fx.owner,
        )
        .expect(201);
      const wo = await a
        .doc(
          '/write-offs',
          {
            locationId: fx.warehouse.id,
            writeOffReason: 'LOST',
            lines: ['40', '41', '42'].map((size) => ({
              productId: fx.packed.id,
              mode: 'UNIT',
              size,
              quantity: 5,
            })),
          },
          fx.owner,
        )
        .expect(201);
      expect((await stockOf(fx, fx.packed.id, fx.warehouse.id)).openPacks).toEqual([]);

      const rev = await cancel(wo.body.id, fx.owner).expect(201);
      // Har qator: 5 × 6666.6667 = 33333.3335 → 33333.33; uch qator = 99999.99
      expect(rev.body.costTotal).toBe('-99999.99');
      const stock = await stockOf(fx, fx.packed.id, fx.warehouse.id);
      expect(stock.openPacks).toEqual([
        expect.objectContaining({
          status: 'OPEN',
          items: [
            { size: '40', quantity: 5 },
            { size: '41', quantity: 5 },
            { size: '42', quantity: 5 },
          ],
        }),
      ]);
    });

    it('cancels an expense: payments are reversed', async () => {
      const fx = await fixture();
      const p = await purchase(fx);
      const ex = await a
        .doc(
          '/expenses',
          {
            expenseKind: 'TRANSPORT',
            relatedDocId: p.id,
            currency: 'UZS',
            total: '50000.00',
            payments: [{ method: 'CLICK_PAYME', currency: 'UZS', amount: '30000.00' }],
          },
          fx.owner,
        )
        .expect(201);
      const rev = await cancel(ex.body.id, fx.owner).expect(201);
      expect(rev.body).toMatchObject({ total: '-50000.00', expenseKind: 'TRANSPORT' });
      expect(rev.body.payments).toEqual([
        expect.objectContaining({ method: 'CLICK_PAYME', amount: '30000.00' }),
      ]);
      const sum = await ctx.prisma.payment.aggregate({
        where: { companyId: fx.owner.companyId },
        _sum: { amount: true },
      });
      expect(sum._sum.amount?.toFixed(2)).toBe('0.00');
    });
  });
});
