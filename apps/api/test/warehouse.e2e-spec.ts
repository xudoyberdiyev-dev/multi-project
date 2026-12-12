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

describe('Warehouse documents (e2e)', () => {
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

  async function fixture(): Promise<Fixture> {
    return setupFixture(ctx, await ownerSession(ctx));
  }

  function purchaseBody(fx: Fixture, extra: Record<string, unknown> = {}, line = {}) {
    return {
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
    };
  }

  async function purchase(fx: Fixture, extra: Record<string, unknown> = {}, line = {}) {
    const res = await a.doc('/purchases', purchaseBody(fx, extra, line), fx.owner);
    if (res.status !== 201) throw new Error(`purchase: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body;
  }

  const stockOf = async (fx: Fixture, productId: string, locationId: string, who?: LoggedIn) =>
    (
      await a
        .get(`/stock/products/${productId}?locationId=${locationId}`, who ?? fx.owner)
        .expect(200)
    ).body;

  // ───────────────────────────── kirim ─────────────────────────────

  describe('POST /purchases', () => {
    it('PACKED with default composition: batch, stock, movements, partial payment → supplier debt', async () => {
      const fx = await fixture();
      const doc = await purchase(fx, {
        payments: [{ method: 'CASH', currency: 'UZS', amount: '120000.00' }],
        note: 'Birinchi kirim',
      });
      expect(doc).toMatchObject({
        type: 'PURCHASE',
        number: `KR-${year}-000001`,
        status: 'POSTED',
        currency: 'UZS',
        rate: '12800.0000',
        subtotal: '300000.00',
        total: '300000.00',
        costTotal: '300000.00',
        supplierId: fx.supplier.id,
        locationId: fx.warehouse.id,
        note: 'Birinchi kirim',
        reversalOfId: null,
        reversedById: null,
      });
      expect(doc.lines).toEqual([
        expect.objectContaining({
          productId: fx.packed.id,
          mode: 'FULL_PACK',
          size: '',
          quantity: 3,
          unitPrice: '100000.00',
          amount: '300000.00',
          costAmount: '300000.00',
          batchId: expect.any(String),
        }),
      ]);
      expect(doc.payments).toEqual([
        { id: expect.any(String), method: 'CASH', currency: 'UZS', amount: '-120000.00' },
      ]);

      const batch = await ctx.prisma.batch.findUniqueOrThrow({
        where: { id: doc.lines[0].batchId },
        include: { packItems: { orderBy: { size: 'asc' } } },
      });
      expect(batch).toMatchObject({ currency: 'UZS', unitsPerPack: 15 });
      expect(batch.packCost?.toFixed(2)).toBe('100000.00');
      expect(batch.unitCost.toFixed(4)).toBe('6666.6667');
      expect(batch.rate.toFixed(4)).toBe('12800.0000');
      expect(batch.packItems.map((p) => [p.size, p.quantity])).toEqual([
        ['40', 5],
        ['41', 5],
        ['42', 5],
      ]);

      const stock = await stockOf(fx, fx.packed.id, fx.warehouse.id);
      expect(stock).toMatchObject({ fullPacks: 3, openPacks: [], pieces: [] });
      expect(stock.batches).toEqual([
        expect.objectContaining({
          id: batch.id,
          packCost: '100000.00',
          unitCost: '6666.6667',
          unitsPerPack: 15,
          fullPacks: 3,
        }),
      ]);

      const movements = await ctx.prisma.stockMovement.findMany({ where: { documentId: doc.id } });
      expect(movements).toHaveLength(1);
      expect(movements[0]).toMatchObject({ form: 'FULL_PACK', quantity: 3, batchId: batch.id });
      expect(movements[0].unitCost.toFixed(4)).toBe('100000.0000');

      const supplier = await a.get(`/suppliers/${fx.supplier.id}`, fx.owner).expect(200);
      expect(supplier.body.balances).toEqual([{ currency: 'UZS', debt: '180000.00' }]);
      const ledger = await ctx.prisma.counterpartyLedger.findMany({
        where: { documentId: doc.id },
      });
      expect(ledger).toHaveLength(1);
      expect(ledger[0]).toMatchObject({
        kind: 'DEBT',
        supplierId: fx.supplier.id,
        currency: 'UZS',
      });
      expect(ledger[0].amount.toFixed(2)).toBe('180000.00');

      const audit = await ctx.prisma.auditLog.findFirst({ where: { entityId: doc.id } });
      expect(audit).toMatchObject({ action: 'document.post', userId: fx.owner.userId });

      // Ikkinchi kirim — keyingi raqam; to'liq to'lov — qarz o'zgarmaydi.
      const second = await purchase(fx, {
        payments: [{ method: 'CARD', currency: 'UZS', amount: '300000.00' }],
      });
      expect(second.number).toBe(`KR-${year}-000002`);
      const after = await a.get(`/suppliers/${fx.supplier.id}`, fx.owner).expect(200);
      expect(after.body.balances).toEqual([{ currency: 'UZS', debt: '180000.00' }]);
    });

    it('custom packItems are stored per batch (FR-XAR-03); unitCost = packCost / units, 4 dp', async () => {
      const fx = await fixture();
      const doc = await purchase(
        fx,
        {},
        {
          quantity: 1,
          packItems: [
            { size: '39', quantity: 3 },
            { size: '40', quantity: 4 },
            { size: '41', quantity: 5 },
          ],
        },
      );
      const batch = await ctx.prisma.batch.findUniqueOrThrow({
        where: { id: doc.lines[0].batchId },
        include: { packItems: { orderBy: { size: 'asc' } } },
      });
      expect(batch.unitsPerPack).toBe(12);
      expect(batch.unitCost.toFixed(4)).toBe('8333.3333');
      expect(batch.packItems.map((p) => [p.size, p.quantity])).toEqual([
        ['39', 3],
        ['40', 4],
        ['41', 5],
      ]);
      // Hech narsa to'lanmagan — butun summa qarz.
      const supplier = await a.get(`/suppliers/${fx.supplier.id}`, fx.owner).expect(200);
      expect(supplier.body.balances).toEqual([{ currency: 'UZS', debt: '100000.00' }]);
    });

    it('PIECE product with sizes; size must match an active size', async () => {
      const fx = await fixture();
      const doc = await purchase(fx, {
        lines: [
          {
            productId: fx.piece.id,
            mode: 'PIECE',
            quantity: 4,
            unitPrice: '150000.00',
            size: '1.5',
          },
          { productId: fx.piece.id, mode: 'PIECE', quantity: 2, unitPrice: '210000.50', size: '2' },
        ],
      });
      expect(doc.total).toBe('1020001.00');
      const batch = await ctx.prisma.batch.findUniqueOrThrow({
        where: { id: doc.lines[1].batchId },
      });
      expect(batch.packCost).toBeNull();
      expect(batch.unitsPerPack).toBeNull();
      expect(batch.unitCost.toFixed(4)).toBe('210000.5000');
      const stock = await stockOf(fx, fx.piece.id, fx.warehouse.id);
      expect(stock.pieces).toEqual([
        { size: '1.5', quantity: 4 },
        { size: '2', quantity: 2 },
      ]);

      const bad = async (line: object, field: string) => {
        const res = await a.doc('/purchases', purchaseBody(fx, { lines: [line] }), fx.owner);
        expectProblem(res, 400, 'VALIDATION');
        expect(res.body.errors[0].field).toBe(field);
      };
      const pieceLine = { productId: fx.piece.id, mode: 'PIECE', quantity: 1, unitPrice: '1.00' };
      await bad({ ...pieceLine, size: '3' }, 'lines.0.size');
      await bad(pieceLine, 'lines.0.size'); // o'lchamsiz qator yo'q
      await bad({ ...pieceLine, mode: 'FULL_PACK', size: '2' }, 'lines.0.mode');
      await bad(
        { ...pieceLine, size: '2', packItems: [{ size: '2', quantity: 1 }] },
        'lines.0.packItems',
      );
      const packedLine = { productId: fx.packed.id, quantity: 1, unitPrice: '1.00' };
      await bad({ ...packedLine, mode: 'UNIT' }, 'lines.0.mode');
      await bad({ ...packedLine, mode: 'FULL_PACK', size: '40' }, 'lines.0.size');
    });

    it('payments: PAYMENT_MISMATCH when overpaid; other currency → 400', async () => {
      const fx = await fixture();
      const over = await a.doc(
        '/purchases',
        purchaseBody(fx, {
          payments: [
            { method: 'CASH', currency: 'UZS', amount: '200000.00' },
            { method: 'CARD', currency: 'UZS', amount: '100000.01' },
          ],
        }),
        fx.owner,
      );
      expectProblem(over, 409, 'PAYMENT_MISMATCH');
      const usd = await a.doc(
        '/purchases',
        purchaseBody(fx, { payments: [{ method: 'CASH', currency: 'USD', amount: '1.00' }] }),
        fx.owner,
      );
      expectProblem(usd, 400, 'VALIDATION');
      expect(usd.body.errors[0].field).toBe('payments.0.currency');
      const zero = await a.doc(
        '/purchases',
        purchaseBody(fx, { payments: [{ method: 'CASH', currency: 'UZS', amount: '0.00' }] }),
        fx.owner,
      );
      expectProblem(zero, 400, 'VALIDATION');
      const numeric = await a.doc(
        '/purchases',
        purchaseBody(fx, {}, { unitPrice: 100000 }),
        fx.owner,
      );
      expectProblem(numeric, 400, 'VALIDATION');
      expect(await ctx.prisma.document.count({ where: { companyId: fx.owner.companyId } })).toBe(0);
    });

    it('Idempotency-Key: missing → 400; same key + same user → same document, no duplicate stock', async () => {
      const fx = await fixture();
      const missing = await a.doc('/purchases', purchaseBody(fx), fx.owner, null);
      expectProblem(missing, 400, 'VALIDATION');
      expect(missing.body.errors[0].field).toBe('Idempotency-Key');

      const first = await a.doc('/purchases', purchaseBody(fx), fx.owner, 'key-1').expect(201);
      const again = await a.doc('/purchases', purchaseBody(fx), fx.owner, 'key-1').expect(201);
      expect(again.body).toEqual(first.body);
      expect(await ctx.prisma.document.count({ where: { companyId: fx.owner.companyId } })).toBe(1);
      expect((await stockOf(fx, fx.packed.id, fx.warehouse.id)).fullPacks).toBe(3);

      // Boshqa foydalanuvchi shu kalit bilan — alohida hujjat.
      const colleague = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, { companyId: fx.owner.companyId }),
      );
      const theirs = await a.doc('/purchases', purchaseBody(fx), colleague, 'key-1').expect(201);
      expect(theirs.body.id).not.toBe(first.body.id);
      expect((await stockOf(fx, fx.packed.id, fx.warehouse.id)).fullPacks).toBe(6);
    });

    it('inactive or foreign supplier/location/product → 400; future date → 400; 403 without permission', async () => {
      const fx = await fixture();
      const other = await fixture();
      const expect400 = async (body: object, field: string) => {
        const res = await a.doc('/purchases', body, fx.owner);
        expectProblem(res, 400, 'VALIDATION');
        expect(res.body.errors[0].field).toBe(field);
      };
      await expect400(purchaseBody(fx, { supplierId: other.supplier.id }), 'supplierId');
      await expect400(purchaseBody(fx, { locationId: other.warehouse.id }), 'locationId');
      await expect400(purchaseBody(fx, {}, { productId: other.packed.id }), 'lines.0.productId');
      await expect400(purchaseBody(fx, { documentDate: daysAgo(-3) }), 'documentDate');

      await a.patch(`/suppliers/${fx.supplier.id}`, { isActive: false }, fx.owner).expect(200);
      await expect400(purchaseBody(fx), 'supplierId');
      await a.patch(`/suppliers/${fx.supplier.id}`, { isActive: true }, fx.owner).expect(200);
      await a.patch(`/locations/${fx.warehouse.id}`, { isActive: false }, fx.owner).expect(200);
      await expect400(purchaseBody(fx), 'locationId');
      await a.patch(`/locations/${fx.warehouse.id}`, { isActive: true }, fx.owner).expect(200);
      await a.patch(`/products/${fx.packed.id}`, { isActive: false }, fx.owner).expect(200);
      await expect400(purchaseBody(fx), 'lines.0.productId');

      const clerk = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, {
          companyId: fx.owner.companyId,
          permissions: ['stock.view'],
        }),
      );
      expectProblem(await a.doc('/purchases', purchaseBody(fx), clerk), 403, 'FORBIDDEN');
    });
  });

  // ───────────────────────────── qadoq ochish ─────────────────────────────

  describe('POST /pack-openings', () => {
    it('opens full packs FIFO across batches with each batch composition (FR-OMB-05, -09)', async () => {
      const fx = await fixture();
      const older = await purchase(
        fx,
        { documentDate: daysAgo(5) },
        {
          quantity: 1,
          unitPrice: '120000.00',
          packItems: [
            { size: '40', quantity: 6 },
            { size: '41', quantity: 6 },
          ],
        },
      );
      const newer = await purchase(fx, { documentDate: daysAgo(1) }, { quantity: 2 });

      const doc = await a
        .doc(
          '/pack-openings',
          { locationId: fx.warehouse.id, productId: fx.packed.id, count: 2 },
          fx.owner,
        )
        .expect(201);
      expect(doc.body).toMatchObject({
        type: 'PACK_OPEN',
        number: `QO-${year}-000001`,
        currency: 'UZS',
        rate: '12800.0000',
        total: '0.00',
        costTotal: '220000.00',
      });
      expect(doc.body.lines).toEqual([
        expect.objectContaining({ mode: 'FULL_PACK', quantity: 2, costAmount: '220000.00' }),
      ]);

      const stock = await stockOf(fx, fx.packed.id, fx.warehouse.id);
      expect(stock.fullPacks).toBe(1);
      expect(stock.openPacks).toEqual([
        expect.objectContaining({
          batchId: older.lines[0].batchId,
          origin: 'OPENED',
          status: 'OPEN',
          items: [
            { size: '40', quantity: 6 },
            { size: '41', quantity: 6 },
          ],
        }),
        expect.objectContaining({
          batchId: newer.lines[0].batchId,
          items: [
            { size: '40', quantity: 5 },
            { size: '41', quantity: 5 },
            { size: '42', quantity: 5 },
          ],
        }),
      ]);
      const packs = await ctx.prisma.openPack.findMany({ where: { documentId: doc.body.id } });
      expect(packs).toHaveLength(2);

      const movements = await ctx.prisma.stockMovement.findMany({
        where: { documentId: doc.body.id },
        orderBy: { id: 'asc' },
      });
      const full = movements.filter((m) => m.form === 'FULL_PACK');
      expect(full.map((m) => [m.batchId, m.quantity, m.unitCost.toFixed(4)])).toEqual([
        [older.lines[0].batchId, -1, '120000.0000'],
        [newer.lines[0].batchId, -1, '100000.0000'],
      ]);
      const units = movements.filter((m) => m.form === 'OPEN_PACK_UNIT');
      expect(units.reduce((s, m) => s + m.quantity, 0)).toBe(27);
      expect(units.find((m) => m.batchId === older.lines[0].batchId)?.unitCost.toFixed(4)).toBe(
        '10000.0000',
      );

      // Yetarli emas → 409, tafsilot bilan; hech narsa o'zgarmaydi.
      const short = await a.doc(
        '/pack-openings',
        { locationId: fx.warehouse.id, productId: fx.packed.id, count: 5 },
        fx.owner,
      );
      expectProblem(short, 409, 'STOCK_INSUFFICIENT');
      expect(short.body.errors).toEqual([
        { lineIndex: 0, productId: fx.packed.id, size: '', requested: 5, available: 1 },
      ]);
      expect((await stockOf(fx, fx.packed.id, fx.warehouse.id)).fullPacks).toBe(1);

      const piece = await a.doc(
        '/pack-openings',
        { locationId: fx.warehouse.id, productId: fx.piece.id, count: 1 },
        fx.owner,
      );
      expectProblem(piece, 400, 'VALIDATION');
    });

    it('units are taken FIFO from open packs; an emptied pack becomes EMPTY and disappears (FR-OMB-07, -08)', async () => {
      const fx = await fixture();
      await purchase(fx, { documentDate: daysAgo(2) }, { quantity: 2 });
      await a
        .doc(
          '/pack-openings',
          { locationId: fx.warehouse.id, productId: fx.packed.id, count: 1 },
          fx.owner,
        )
        .expect(201);
      await a
        .doc(
          '/pack-openings',
          { locationId: fx.warehouse.id, productId: fx.packed.id, count: 1 },
          fx.owner,
        )
        .expect(201);
      const [first, second] = (await stockOf(fx, fx.packed.id, fx.warehouse.id)).openPacks;

      // 7 juft 40-o'lcham: birinchi (eski) qadoqdan 5, ikkinchisidan 2.
      await a
        .doc(
          '/write-offs',
          {
            locationId: fx.warehouse.id,
            writeOffReason: 'DAMAGED',
            lines: [{ productId: fx.packed.id, mode: 'UNIT', size: '40', quantity: 7 }],
          },
          fx.owner,
        )
        .expect(201);
      let stock = await stockOf(fx, fx.packed.id, fx.warehouse.id);
      expect(stock.openPacks.map((p: { id: string; items: unknown }) => [p.id, p.items])).toEqual([
        [
          first.id,
          [
            { size: '41', quantity: 5 },
            { size: '42', quantity: 5 },
          ],
        ],
        [
          second.id,
          [
            { size: '40', quantity: 3 },
            { size: '41', quantity: 5 },
            { size: '42', quantity: 5 },
          ],
        ],
      ]);

      // Birinchi qadoqni bo'shatamiz → EMPTY, ko'rinmaydi; to'liq qadoq bo'lib qaytmaydi.
      await a
        .doc(
          '/write-offs',
          {
            locationId: fx.warehouse.id,
            writeOffReason: 'LOST',
            lines: [
              { productId: fx.packed.id, mode: 'UNIT', size: '41', quantity: 5 },
              { productId: fx.packed.id, mode: 'UNIT', size: '42', quantity: 5 },
            ],
          },
          fx.owner,
        )
        .expect(201);
      stock = await stockOf(fx, fx.packed.id, fx.warehouse.id);
      expect(stock.openPacks.map((p: { id: string }) => p.id)).toEqual([second.id]);
      expect(stock.fullPacks).toBe(0);
      const emptied = await ctx.prisma.openPack.findUniqueOrThrow({ where: { id: first.id } });
      expect(emptied.status).toBe('EMPTY');

      const list = await a.get(`/stock?locationId=${fx.warehouse.id}`, fx.owner).expect(200);
      expect(list.body.items).toEqual([
        expect.objectContaining({
          productId: fx.packed.id,
          fullPacks: 0,
          openPackUnits: 13,
          totalUnits: 13,
        }),
      ]);
    });
  });

  // ───────────────────────────── ko'chirish ─────────────────────────────

  describe('POST /transfers', () => {
    it('WAREHOUSE→STORE allows only FULL_PACK (TRANSFER_FORM_INVALID) and keeps batch & cost', async () => {
      const fx = await fixture();
      const p = await purchase(fx, {}, { quantity: 3 });
      await a
        .doc(
          '/pack-openings',
          { locationId: fx.warehouse.id, productId: fx.packed.id, count: 1 },
          fx.owner,
        )
        .expect(201);

      const invalid = await a.doc(
        '/transfers',
        {
          locationId: fx.warehouse.id,
          toLocationId: fx.store.id,
          lines: [
            { productId: fx.packed.id, mode: 'FULL_PACK', quantity: 1 },
            { productId: fx.packed.id, mode: 'UNIT', size: '40', quantity: 2 },
          ],
        },
        fx.owner,
      );
      expectProblem(invalid, 409, 'TRANSFER_FORM_INVALID');
      expect(invalid.body.errors).toEqual([{ lineIndex: 1, mode: 'UNIT' }]);
      expect((await stockOf(fx, fx.packed.id, fx.warehouse.id)).fullPacks).toBe(2);

      const same = await a.doc(
        '/transfers',
        {
          locationId: fx.warehouse.id,
          toLocationId: fx.warehouse.id,
          lines: [{ productId: fx.packed.id, mode: 'FULL_PACK', quantity: 1 }],
        },
        fx.owner,
      );
      expectProblem(same, 400, 'VALIDATION');

      const doc = await a
        .doc(
          '/transfers',
          {
            locationId: fx.warehouse.id,
            toLocationId: fx.store.id,
            lines: [{ productId: fx.packed.id, mode: 'FULL_PACK', quantity: 2 }],
            note: "Do'konga",
          },
          fx.owner,
        )
        .expect(201);
      expect(doc.body).toMatchObject({
        type: 'TRANSFER',
        number: `KC-${year}-000001`,
        locationId: fx.warehouse.id,
        toLocationId: fx.store.id,
        costTotal: '200000.00',
        total: '0.00',
      });
      const store = await stockOf(fx, fx.packed.id, fx.store.id);
      expect(store.fullPacks).toBe(2);
      expect(store.batches).toEqual([
        expect.objectContaining({
          id: p.lines[0].batchId,
          packCost: '100000.00',
          unitCost: '6666.6667',
        }),
      ]);
      const moves = await ctx.prisma.stockMovement.findMany({ where: { documentId: doc.body.id } });
      expect(
        moves.map((m) => [m.locationId, m.quantity, m.batchId, m.unitCost.toFixed(4)]).sort(),
      ).toEqual(
        [
          [fx.store.id, 2, p.lines[0].batchId, '100000.0000'],
          [fx.warehouse.id, -2, p.lines[0].batchId, '100000.0000'],
        ].sort(),
      );
      expect((await stockOf(fx, fx.packed.id, fx.warehouse.id)).fullPacks).toBe(0);
    });

    it('STORE→WAREHOUSE UNIT goes into an open pack of the same batch (created, then reused)', async () => {
      const fx = await fixture();
      const p = await purchase(fx, { locationId: fx.store.id }, { quantity: 1 });
      await a
        .doc(
          '/pack-openings',
          { locationId: fx.store.id, productId: fx.packed.id, count: 1 },
          fx.owner,
        )
        .expect(201);

      const t1 = await a
        .doc(
          '/transfers',
          {
            locationId: fx.store.id,
            toLocationId: fx.warehouse.id,
            lines: [{ productId: fx.packed.id, mode: 'UNIT', size: '40', quantity: 3 }],
          },
          fx.owner,
        )
        .expect(201);
      expect(t1.body.costTotal).toBe('20000.00'); // 3 × 6666.6667 = 20000.0001 → 20000.00
      let wh = await stockOf(fx, fx.packed.id, fx.warehouse.id);
      expect(wh.openPacks).toEqual([
        expect.objectContaining({
          batchId: p.lines[0].batchId,
          origin: 'OPENED',
          items: [{ size: '40', quantity: 3 }],
        }),
      ]);
      const created = await ctx.prisma.openPack.findUniqueOrThrow({
        where: { id: wh.openPacks[0].id },
      });
      expect(created.documentId).toBe(t1.body.id);

      await a
        .doc(
          '/transfers',
          {
            locationId: fx.store.id,
            toLocationId: fx.warehouse.id,
            lines: [
              { productId: fx.packed.id, mode: 'UNIT', size: '40', quantity: 1 },
              { productId: fx.packed.id, mode: 'UNIT', size: '42', quantity: 2 },
            ],
          },
          fx.owner,
        )
        .expect(201);
      wh = await stockOf(fx, fx.packed.id, fx.warehouse.id);
      expect(wh.openPacks).toHaveLength(1);
      expect(wh.openPacks[0].items).toEqual([
        { size: '40', quantity: 4 },
        { size: '42', quantity: 2 },
      ]);
      const store = await stockOf(fx, fx.packed.id, fx.store.id);
      expect(store.openPacks[0].items).toEqual([
        { size: '40', quantity: 1 },
        { size: '41', quantity: 5 },
        { size: '42', quantity: 3 },
      ]);
    });

    it('PIECE products move between stores and to stores (no packs)', async () => {
      const fx = await fixture();
      await purchase(fx, {
        lines: [
          { productId: fx.piece.id, mode: 'PIECE', quantity: 3, unitPrice: '150000.00', size: '2' },
        ],
      });
      await a
        .doc(
          '/transfers',
          {
            locationId: fx.warehouse.id,
            toLocationId: fx.store.id,
            lines: [{ productId: fx.piece.id, mode: 'PIECE', size: '2', quantity: 2 }],
          },
          fx.owner,
        )
        .expect(201);
      await a
        .doc(
          '/transfers',
          {
            locationId: fx.store.id,
            toLocationId: fx.store2.id,
            lines: [{ productId: fx.piece.id, mode: 'PIECE', size: '2', quantity: 1 }],
          },
          fx.owner,
        )
        .expect(201);
      expect((await stockOf(fx, fx.piece.id, fx.store.id)).pieces).toEqual([
        { size: '2', quantity: 1 },
      ]);
      expect((await stockOf(fx, fx.piece.id, fx.store2.id)).pieces).toEqual([
        { size: '2', quantity: 1 },
      ]);
    });
  });

  // ───────────────────────────── brak, xarajat ─────────────────────────────

  describe('POST /write-offs', () => {
    it('costTotal = Σ qty × unitCost converted to UZS at the document-day rate (FR-QAY-06, FR-HIS-04)', async () => {
      const fx = await fixture();
      // UZS: 1 qadoq (100000) + 1 dona (150000)
      await purchase(fx, {
        lines: [
          { productId: fx.packed.id, mode: 'FULL_PACK', quantity: 2, unitPrice: '100000.00' },
          {
            productId: fx.piece.id,
            mode: 'PIECE',
            quantity: 2,
            unitPrice: '150000.00',
            size: '1.5',
          },
        ],
      });
      const doc = await a
        .doc(
          '/write-offs',
          {
            locationId: fx.warehouse.id,
            writeOffReason: 'DAMAGED',
            lines: [
              { productId: fx.packed.id, mode: 'FULL_PACK', quantity: 1 },
              { productId: fx.piece.id, mode: 'PIECE', size: '1.5', quantity: 1 },
            ],
            note: 'Namlik',
          },
          fx.owner,
        )
        .expect(201);
      expect(doc.body).toMatchObject({
        type: 'WRITE_OFF',
        number: `BR-${year}-000001`,
        writeOffReason: 'DAMAGED',
        currency: 'UZS',
        total: '0.00',
        costTotal: '250000.00',
      });
      expect(doc.body.lines.map((l: { costAmount: string }) => l.costAmount)).toEqual([
        '100000.00',
        '150000.00',
      ]);

      // USD partiya: kirim kursi 12000 (o'tgan sana), brak kuni kursi 12800 ishlatiladi.
      const fx2 = await fixture();
      const usd = await purchase(
        fx2,
        { currency: 'USD', documentDate: daysAgo(10) },
        {
          quantity: 1,
          unitPrice: '15.00',
        },
      );
      expect(usd.rate).toBe('12000.0000');
      await a
        .doc(
          '/pack-openings',
          { locationId: fx2.warehouse.id, productId: fx2.packed.id, count: 1 },
          fx2.owner,
        )
        .expect(201);
      const wo = await a
        .doc(
          '/write-offs',
          {
            locationId: fx2.warehouse.id,
            writeOffReason: 'OTHER',
            lines: [{ productId: fx2.packed.id, mode: 'UNIT', size: '41', quantity: 2 }],
          },
          fx2.owner,
        )
        .expect(201);
      expect(wo.body.rate).toBe('12800.0000');
      expect(wo.body.costTotal).toBe('25600.00'); // 2 × 1.0000 USD × 12800
    });

    it('STOCK_INSUFFICIENT lists every short line; nothing is written', async () => {
      const fx = await fixture();
      await purchase(fx, {
        lines: [
          { productId: fx.packed.id, mode: 'FULL_PACK', quantity: 2, unitPrice: '100000.00' },
          { productId: fx.piece.id, mode: 'PIECE', quantity: 1, unitPrice: '150000.00', size: '2' },
        ],
      });
      const before = await ctx.prisma.document.count({ where: { companyId: fx.owner.companyId } });
      const res = await a.doc(
        '/write-offs',
        {
          locationId: fx.warehouse.id,
          writeOffReason: 'LOST',
          lines: [
            { productId: fx.packed.id, mode: 'FULL_PACK', quantity: 1 },
            { productId: fx.packed.id, mode: 'FULL_PACK', quantity: 2 },
            { productId: fx.packed.id, mode: 'UNIT', size: '40', quantity: 3 },
            { productId: fx.piece.id, mode: 'PIECE', size: '2', quantity: 1 },
          ],
        },
        fx.owner,
      );
      expectProblem(res, 409, 'STOCK_INSUFFICIENT');
      expect(res.body.errors).toEqual([
        { lineIndex: 1, productId: fx.packed.id, size: '', requested: 2, available: 1 },
        { lineIndex: 2, productId: fx.packed.id, size: '40', requested: 3, available: 0 },
      ]);
      expect(await ctx.prisma.document.count({ where: { companyId: fx.owner.companyId } })).toBe(
        before,
      );
      expect((await stockOf(fx, fx.packed.id, fx.warehouse.id)).fullPacks).toBe(2);
      expect((await stockOf(fx, fx.piece.id, fx.warehouse.id)).pieces).toEqual([
        { size: '2', quantity: 1 },
      ]);
    });

    it('ADR-016: two concurrent requests for the last full pack → exactly one 201 and one 409', async () => {
      const fx = await fixture();
      const writeOff = {
        locationId: fx.warehouse.id,
        writeOffReason: 'LOST',
        lines: [{ productId: fx.packed.id, mode: 'FULL_PACK', quantity: 1 }],
      };
      const transfer = {
        locationId: fx.warehouse.id,
        toLocationId: fx.store.id,
        lines: [{ productId: fx.packed.id, mode: 'FULL_PACK', quantity: 1 }],
      };
      // Bir necha raund: har safar omborda aynan bitta qadoq qoladi.
      for (let round = 0; round < 5; round++) {
        await purchase(fx, {}, { quantity: 1 });
        const results = await Promise.all([
          a.doc('/write-offs', writeOff, fx.owner),
          a.doc('/transfers', transfer, fx.owner),
        ]);
        expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
        const failed = results.find((r) => r.status === 409)!;
        expectProblem(failed, 409, 'STOCK_INSUFFICIENT');
        expect(failed.body.errors[0]).toMatchObject({ requested: 1, available: 0 });

        const wh = await ctx.prisma.stockFullPack.aggregate({
          where: { locationId: fx.warehouse.id },
          _sum: { quantity: true },
        });
        expect(wh._sum.quantity).toBe(0);
      }
      const negative = await ctx.prisma.stockFullPack.count({ where: { quantity: { lt: 0 } } });
      expect(negative).toBe(0);
    });

    it('validates mode/size and relatedDocId', async () => {
      const fx = await fixture();
      const base = { locationId: fx.warehouse.id, writeOffReason: 'DAMAGED' };
      const r1 = await a.doc(
        '/write-offs',
        { ...base, lines: [{ productId: fx.packed.id, mode: 'UNIT', quantity: 1 }] },
        fx.owner,
      );
      expectProblem(r1, 400, 'VALIDATION');
      expect(r1.body.errors[0].field).toBe('lines.0.size');
      const r2 = await a.doc(
        '/write-offs',
        { ...base, lines: [{ productId: fx.packed.id, mode: 'HALF_PACK', quantity: 1 }] },
        fx.owner,
      );
      expectProblem(r2, 400, 'VALIDATION');
      const other = await fixture();
      const foreign = await purchase(other);
      const r3 = await a.doc(
        '/write-offs',
        {
          ...base,
          relatedDocId: foreign.id,
          lines: [{ productId: fx.packed.id, mode: 'FULL_PACK', quantity: 1 }],
        },
        fx.owner,
      );
      expectProblem(r3, 400, 'VALIDATION');
      expect(r3.body.errors[0].field).toBe('relatedDocId');
      const r4 = await a.doc(
        '/write-offs',
        { ...base, writeOffReason: 'STOLEN', lines: [] },
        fx.owner,
      );
      expectProblem(r4, 400, 'VALIDATION');
    });
  });

  describe('POST /expenses', () => {
    it('records a goods-related expense linked to a purchase, not added to batch cost (FR-XAR-06)', async () => {
      const fx = await fixture();
      const p = await purchase(fx);
      const doc = await a
        .doc(
          '/expenses',
          {
            expenseKind: 'TRANSPORT',
            relatedDocId: p.id,
            currency: 'UZS',
            total: '50000.00',
            payments: [{ method: 'CASH', currency: 'UZS', amount: '50000.00' }],
            note: "Yo'l haqi",
          },
          fx.owner,
        )
        .expect(201);
      expect(doc.body).toMatchObject({
        type: 'EXPENSE',
        number: `XR-${year}-000001`,
        expenseKind: 'TRANSPORT',
        relatedDocId: p.id,
        total: '50000.00',
        costTotal: '0.00',
        lines: [],
        payments: [expect.objectContaining({ method: 'CASH', amount: '-50000.00' })],
      });
      const batch = await ctx.prisma.batch.findUniqueOrThrow({ where: { id: p.lines[0].batchId } });
      expect(batch.unitCost.toFixed(4)).toBe('6666.6667');
      expect(batch.packCost?.toFixed(2)).toBe('100000.00');

      const transfer = await a
        .doc(
          '/transfers',
          {
            locationId: fx.warehouse.id,
            toLocationId: fx.store.id,
            lines: [{ productId: fx.packed.id, mode: 'FULL_PACK', quantity: 1 }],
          },
          fx.owner,
        )
        .expect(201);
      const notPurchase = await a.doc(
        '/expenses',
        {
          expenseKind: 'OTHER_GOODS',
          relatedDocId: transfer.body.id,
          currency: 'UZS',
          total: '1.00',
        },
        fx.owner,
      );
      expectProblem(notPurchase, 400, 'VALIDATION');
      const over = await a.doc(
        '/expenses',
        {
          expenseKind: 'TRANSPORT',
          currency: 'USD',
          total: '10.00',
          payments: [{ method: 'CARD', currency: 'USD', amount: '10.50' }],
        },
        fx.owner,
      );
      expectProblem(over, 409, 'PAYMENT_MISMATCH');
      const zero = await a.doc(
        '/expenses',
        { expenseKind: 'TRANSPORT', currency: 'UZS', total: '0.00' },
        fx.owner,
      );
      expectProblem(zero, 400, 'VALIDATION');
    });
  });

  // ───────────────────────────── qoldiq ─────────────────────────────

  describe('GET /stock', () => {
    it('totals per product × location, isLow, filters, costValue only with cost.view', async () => {
      const fx = await fixture();
      // Ombor: 2 qadoq (15 + 12 juft), ochilgandan keyin: 1 to'liq (12) + ochiq 15
      await purchase(fx, { documentDate: daysAgo(3) }, { quantity: 1 });
      await purchase(
        fx,
        { documentDate: daysAgo(1) },
        {
          quantity: 1,
          unitPrice: '120000.00',
          packItems: [
            { size: '40', quantity: 6 },
            { size: '41', quantity: 6 },
          ],
        },
      );
      await a
        .doc(
          '/pack-openings',
          { locationId: fx.warehouse.id, productId: fx.packed.id, count: 1 },
          fx.owner,
        )
        .expect(201);
      await purchase(fx, {
        currency: 'USD',
        lines: [
          { productId: fx.piece.id, mode: 'PIECE', quantity: 2, unitPrice: '20.00', size: '2' },
        ],
      });

      const res = await a.get(`/stock?locationId=${fx.warehouse.id}`, fx.owner).expect(200);
      const byProduct = Object.fromEntries(
        res.body.items.map((r: { productId: string }) => [r.productId, r]),
      );
      expect(byProduct[fx.packed.id]).toEqual({
        productId: fx.packed.id,
        locationId: fx.warehouse.id,
        fullPacks: 1,
        openPackUnits: 15,
        pieces: 0,
        totalUnits: 27,
        // 120000 (to'liq qadoq) + 15 × 6666.6667 = 100000.0005
        costValue: '220000.00',
        isLow: false,
      });
      expect(byProduct[fx.piece.id]).toMatchObject({
        pieces: 2,
        totalUnits: 2,
        costValue: '512000.00', // 2 × 20 USD × 12800
        isLow: false, // minStock yo'q
      });

      // minStock 30 → kam
      await a.patch(`/products/${fx.packed.id}`, { minStock: 30 }, fx.owner).expect(200);
      const low = await a.get('/stock?lowOnly=true', fx.owner).expect(200);
      expect(
        low.body.items.map((r: { productId: string; isLow: boolean }) => [r.productId, r.isLow]),
      ).toEqual([[fx.packed.id, true]]);
      expectProblem(await a.get('/stock?lowOnly=yes', fx.owner), 400, 'VALIDATION');

      const product = await a.get(`/products/${fx.packed.id}`, fx.owner).expect(200);
      expect(product.body.stockUnits).toBe(27);

      const q = await a.get('/stock?q=krossovka', fx.owner).expect(200);
      expect(q.body.items.map((r: { productId: string }) => r.productId)).toEqual([fx.packed.id]);
      const none = await a.get(`/stock?locationId=${fx.store.id}`, fx.owner).expect(200);
      expect(none.body.items).toEqual([]);
      const page = await a.get('/stock?limit=1', fx.owner).expect(200);
      expect(page.body.items).toHaveLength(1);
      const next = await a
        .get(`/stock?limit=1&cursor=${page.body.nextCursor}`, fx.owner)
        .expect(200);
      expect(next.body.items).toHaveLength(1);
      expect(next.body.items[0].productId).not.toBe(page.body.items[0].productId);
      expect(next.body.nextCursor).toBeNull();

      // cost.view yo'q rol
      const keeper = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, {
          companyId: fx.owner.companyId,
          permissions: ['stock.view'],
        }),
      );
      const hidden = await a.get('/stock', keeper).expect(200);
      expect(hidden.body.items.length).toBe(2);
      for (const row of hidden.body.items) expect(row).not.toHaveProperty('costValue');
      const detail = await stockOf(fx, fx.packed.id, fx.warehouse.id, keeper);
      expect(detail.batches.length).toBe(2);
      for (const b of detail.batches) {
        expect(b).not.toHaveProperty('packCost');
        expect(b).not.toHaveProperty('unitCost');
        expect(b).toHaveProperty('rate');
      }
      expectProblem(
        await a.get(
          '/stock',
          await login(
            ctx,
            await createCompanyWithUser(ctx.prisma, {
              companyId: fx.owner.companyId,
              permissions: ['catalog.view'],
            }),
          ),
        ),
        403,
        'FORBIDDEN',
      );
    });

    it('tenant isolation: other company sees nothing and gets 404 on details', async () => {
      const fx = await fixture();
      await purchase(fx);
      const other = await ownerSession(ctx);
      expect((await a.get('/stock', other).expect(200)).body.items).toEqual([]);
      expectProblem(
        await a.get(`/stock/products/${fx.packed.id}?locationId=${fx.warehouse.id}`, other),
        404,
        'NOT_FOUND',
      );
      expectProblem(await a.get(`/stock/products/${fx.packed.id}`, fx.owner), 400, 'VALIDATION');
      // Boshqa kompaniya joyi/tovari bilan hujjat — 400.
      const res = await a.doc(
        '/pack-openings',
        { locationId: fx.warehouse.id, productId: fx.packed.id, count: 1 },
        other,
      );
      expectProblem(res, 400, 'VALIDATION');
      expect((await stockOf(fx, fx.packed.id, fx.warehouse.id)).fullPacks).toBe(3);
    });
  });
});
