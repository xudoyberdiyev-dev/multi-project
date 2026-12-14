import { randomUUID } from 'node:crypto';
import { PermissionCode } from '../src/auth/permissions';
import { uuidv7 } from '../src/common/ids/uuid7';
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

/**
 * Savdo (FR-SAV-01..14) — qabul ssenariylari T-01..T-04, T-09, T-11..T-13 (docs/design/02-prd-frd.md):
 * "Bolalar 36–39" — 12 juft (har o'lchamdan 3), xarid 120 000/qadoq (juft 10 000),
 * ulgurji qadoq 144 000 (juft 12 000), chakana juft 15 000. Omborda 5 ta to'liq qadoq.
 */
describe('Sales (e2e)', () => {
  let ctx: TestContext;
  let a: ReturnType<typeof api>;
  const year = tashkentYear();

  beforeAll(async () => {
    ctx = await createApp();
    a = api(ctx);
    await seedRate(ctx.prisma, '2020-01-01', '12000');
    await seedRate(ctx.prisma, '2026-12-01', '12500');
    await seedRate(ctx.prisma, tashkentDate(), '12800');
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  interface SalesFixture extends Fixture {
    kids: { id: string };
    customer: { id: string };
  }

  let seq = 0;
  const uniq = (p: string) => `${p} ${++seq}-${Math.random().toString(36).slice(2, 6)}`;

  async function ok<T = any>(
    res: Promise<{ status: number; body: any }>,
    status = 201,
  ): Promise<T> {
    const r = await res;
    if (r.status !== status)
      throw new Error(`expected ${status}: ${r.status} ${JSON.stringify(r.body)}`);
    return r.body as T;
  }

  async function createKidsProduct(
    owner: LoggedIn,
    prices: Record<string, string> = {
      priceCurrency: 'UZS',
      wholesalePackPrice: '144000.00',
      retailUnitPrice: '15000.00',
    },
  ) {
    const cat = await ok(a.post('/categories', { name: uniq('Bolalar') }, owner));
    const pc = await ok(
      a.post(
        '/pack-configs',
        {
          name: uniq('Bolalar 36-39'),
          items: ['36', '37', '38', '39'].map((size) => ({ size, quantity: 3 })),
        },
        owner,
      ),
    );
    const product = await ok(
      a.post(
        '/products',
        {
          categoryId: cat.id,
          packConfigId: pc.id,
          article: uniq('B'),
          name: uniq('Bolalar tuflisi'),
          unitKind: 'PACKED',
        },
        owner,
      ),
    );
    await ok(a.put(`/products/${product.id}/prices`, prices, owner), 200);
    return product as { id: string };
  }

  async function fixture(opts: { packs?: number } = {}): Promise<SalesFixture> {
    const owner = await ownerSession(ctx);
    const fx = await setupFixture(ctx, owner);
    const kids = await createKidsProduct(owner);
    if ((opts.packs ?? 5) > 0) await purchase(fx, kids.id, opts.packs ?? 5, '120000.00');
    const customer = await ok(
      a.post(
        '/customers',
        { name: uniq('Ulgurji mijoz'), type: 'WHOLESALE', defaultDueDays: 10 },
        owner,
      ),
    );
    return { ...fx, kids, customer };
  }

  async function purchase(
    fx: Fixture,
    productId: string,
    quantity: number,
    unitPrice: string,
    extra: Record<string, unknown> = {},
  ) {
    return ok(
      a.doc(
        '/purchases',
        {
          supplierId: fx.supplier.id,
          locationId: fx.warehouse.id,
          currency: 'UZS',
          lines: [{ productId, mode: 'FULL_PACK', quantity, unitPrice }],
          ...extra,
        },
        fx.owner,
      ),
    );
  }

  async function purchasePieces(
    fx: Fixture,
    locationId: string,
    size: string,
    quantity: number,
    unitPrice: string,
  ) {
    return ok(
      a.doc(
        '/purchases',
        {
          supplierId: fx.supplier.id,
          locationId,
          currency: 'UZS',
          lines: [{ productId: fx.piece.id, mode: 'PIECE', size, quantity, unitPrice }],
        },
        fx.owner,
      ),
    );
  }

  const wholesale = (fx: SalesFixture, lines: object[], extra: Record<string, unknown> = {}) => ({
    saleKind: 'WHOLESALE',
    customerId: fx.customer.id,
    currency: 'UZS',
    lines,
    ...extra,
  });

  const cash = (amount: string) => [{ method: 'CASH', currency: 'UZS', amount }];

  const stockOf = async (fx: Fixture, productId: string, locationId: string) =>
    (await a.get(`/stock/products/${productId}?locationId=${locationId}`, fx.owner).expect(200))
      .body;

  // Sprint 4: kartochka balansida muddati o'tgan qism ham bor; bu testlar faqat qarz/avansni tekshiradi.
  const balanceOf = async (fx: SalesFixture, customerId = fx.customer.id) =>
    (
      (await a.get(`/customers/${customerId}`, fx.owner).expect(200)).body.balances as {
        currency: string;
        debt: string;
        advance: string;
      }[]
    ).map(({ currency, debt, advance }) => ({ currency, debt, advance }));

  async function colleague(fx: Fixture, permissions: PermissionCode[]): Promise<LoggedIn> {
    return login(
      ctx,
      await createCompanyWithUser(ctx.prisma, { companyId: fx.owner.companyId, permissions }),
    );
  }

  /** Avans: Sprint 4 dagi to'lov hujjati o'rniga bazaga to'g'ridan-to'g'ri yoziladi. */
  async function seedAdvance(fx: SalesFixture, amount: string) {
    const doc = await ctx.prisma.document.create({
      data: {
        id: uuidv7(),
        companyId: fx.owner.companyId,
        type: 'DEBT_ADJUSTMENT',
        number: uniq('TEST'),
        documentDate: new Date(),
        currency: 'UZS',
        rate: '12800',
        customerId: fx.customer.id,
        createdById: fx.owner.userId,
      },
    });
    await ctx.prisma.counterpartyLedger.create({
      data: {
        id: uuidv7(),
        companyId: fx.owner.companyId,
        documentId: doc.id,
        customerId: fx.customer.id,
        kind: 'ADVANCE',
        currency: 'UZS',
        amount,
      },
    });
    await ctx.prisma.customerBalance.upsert({
      where: { customerId_currency: { customerId: fx.customer.id, currency: 'UZS' } },
      create: {
        customerId: fx.customer.id,
        currency: 'UZS',
        companyId: fx.owner.companyId,
        advance: amount,
      },
      update: { advance: { increment: amount } },
    });
  }

  const docCount = (fx: Fixture) =>
    ctx.prisma.document.count({ where: { companyId: fx.owner.companyId } });

  // ───────────────────────────── qabul ssenariylari ─────────────────────────────

  it('T-01: wholesale full pack paid in cash — stock 5→4, total 144 000, cost 120 000, profit 24 000', async () => {
    const fx = await fixture();
    const sale = await ok(
      a.doc(
        '/sales',
        wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }], {
          payments: cash('144000.00'),
        }),
        fx.owner,
      ),
    );
    expect(sale).toMatchObject({
      type: 'SALE',
      number: `SV-${year}-000001`,
      status: 'POSTED',
      saleKind: 'WHOLESALE',
      locationId: fx.warehouse.id,
      customerId: fx.customer.id,
      currency: 'UZS',
      rate: '12800.0000',
      subtotal: '144000.00',
      discountTotal: '0.00',
      saleDiscount: '0.00',
      total: '144000.00',
      costTotal: '120000.00',
      profit: '24000.00',
      paid: '144000.00',
      advanceUsed: '0.00',
      debt: '0.00',
      dueDate: null,
      packOpenings: [],
    });
    expect(sale.lines).toEqual([
      expect.objectContaining({
        productId: fx.kids.id,
        mode: 'FULL_PACK',
        quantity: 1,
        listPrice: '144000.00',
        unitPrice: '144000.00',
        discountAmount: '0.00',
        amount: '144000.00',
        costAmount: '120000.00',
      }),
    ]);
    expect(sale.payments).toEqual([
      { id: expect.any(String), method: 'CASH', currency: 'UZS', amount: '144000.00' },
    ]);
    expect(sale.receipt).toEqual({
      company: { name: 'Test do`kon', phone: null, address: null },
      customer: expect.objectContaining({ id: fx.customer.id }),
      customerBalance: { currency: 'UZS', debt: '0.00', advance: '0.00' },
    });
    expect((await stockOf(fx, fx.kids.id, fx.warehouse.id)).fullPacks).toBe(4);
    const moves = await ctx.prisma.stockMovement.findMany({ where: { documentId: sale.id } });
    expect(moves).toEqual([expect.objectContaining({ form: 'FULL_PACK', quantity: -1 })]);
  });

  it('T-02: pack moved to the store, opened, 2 pairs of size 37 sold retail — 30 000, cost 20 000', async () => {
    const fx = await fixture();
    await ok(
      a.doc(
        '/transfers',
        {
          locationId: fx.warehouse.id,
          toLocationId: fx.store.id,
          lines: [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }],
        },
        fx.owner,
      ),
    );
    await ok(
      a.doc(
        '/pack-openings',
        { locationId: fx.store.id, productId: fx.kids.id, count: 1 },
        fx.owner,
      ),
    );
    // Joy berilmagan: chakana → do'kon. Mijozsiz naqd savdo (FR-SAV-02).
    const res = await a.doc(
      '/sales',
      {
        saleKind: 'RETAIL',
        currency: 'UZS',
        locationId: fx.store.id,
        lines: [{ productId: fx.kids.id, mode: 'UNIT', size: '37', quantity: 2 }],
        payments: [{ method: 'CARD', currency: 'UZS', amount: '30000.00' }],
      },
      fx.owner,
    );
    const sale = await ok(Promise.resolve(res));
    expect(sale).toMatchObject({
      saleKind: 'RETAIL',
      customerId: null,
      total: '30000.00',
      costTotal: '20000.00',
      profit: '10000.00',
      receipt: { customer: null, customerBalance: null },
    });
    expect(sale.lines[0]).toMatchObject({ listPrice: '15000.00', amount: '30000.00' });
    const store = await stockOf(fx, fx.kids.id, fx.store.id);
    expect(store.openPacks).toHaveLength(1);
    expect(store.openPacks[0].items).toEqual([
      { size: '36', quantity: 3 },
      { size: '37', quantity: 1 },
      { size: '38', quantity: 3 },
      { size: '39', quantity: 3 },
    ]);
  });

  it('FR-SAV-01: default location by kind (wholesale → warehouse, retail → store), overridable', async () => {
    const fx = await fixture();
    // Ikkinchi do'kon fixture'da bor: nom bo'yicha birinchisi tanlanadi.
    const stores = await ctx.prisma.location.findMany({
      where: { companyId: fx.owner.companyId, type: 'STORE', isActive: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    const p = await a
      .post(
        '/sales/preview',
        {
          saleKind: 'RETAIL',
          currency: 'UZS',
          lines: [{ productId: fx.piece.id, mode: 'PIECE', size: '2', quantity: 1 }],
        },
        fx.owner,
      )
      .expect(200);
    expect(p.body.locationId).toBe(stores[0].id);
    const w = await a
      .post(
        '/sales/preview',
        wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }]),
        fx.owner,
      )
      .expect(200);
    expect(w.body.locationId).toBe(fx.warehouse.id);
    const o = await a
      .post(
        '/sales/preview',
        wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }], {
          locationId: fx.store.id,
        }),
        fx.owner,
      )
      .expect(200);
    expect(o.body.locationId).toBe(fx.store.id);
    expect(o.body.shortages).toEqual([
      { lineIndex: 0, productId: fx.kids.id, size: '', requested: 1, available: 0 },
    ]);
  });

  it('T-03: half pack — buyer picks 36×3 and 38×3: pack auto-opened, 72 000, 6 pairs stay in the open pack', async () => {
    const fx = await fixture();
    const sale = await ok(
      a.doc(
        '/sales',
        wholesale(
          fx,
          [
            {
              productId: fx.kids.id,
              mode: 'HALF_PACK',
              items: [
                { size: '36', quantity: 3 },
                { size: '38', quantity: 3 },
              ],
            },
          ],
          { payments: cash('72000.00') },
        ),
        fx.owner,
      ),
    );
    expect(sale).toMatchObject({ total: '72000.00', costTotal: '60000.00', debt: '0.00' });
    expect(sale.lines).toEqual([
      expect.objectContaining({
        mode: 'HALF_PACK',
        lineGroup: 1,
        size: '36',
        quantity: 3,
        listPrice: '12000.00',
        amount: '36000.00',
        costAmount: '30000.00',
      }),
      expect.objectContaining({
        mode: 'HALF_PACK',
        lineGroup: 1,
        size: '38',
        quantity: 3,
        amount: '36000.00',
      }),
    ]);
    expect(sale.packOpenings).toEqual([
      { id: expect.any(String), number: `QO-${year}-000001`, status: 'POSTED' },
    ]);
    const qo = await a.get(`/documents/${sale.packOpenings[0].id}`, fx.owner).expect(200);
    expect(qo.body).toMatchObject({
      type: 'PACK_OPEN',
      relatedDocId: sale.id,
      costTotal: '120000.00',
      lines: [expect.objectContaining({ mode: 'FULL_PACK', quantity: 1 })],
    });
    const wh = await stockOf(fx, fx.kids.id, fx.warehouse.id);
    expect(wh.fullPacks).toBe(4);
    expect(wh.openPacks).toHaveLength(1);
    expect(wh.openPacks[0].items).toEqual([
      { size: '37', quantity: 3 },
      { size: '39', quantity: 3 },
    ]);
  });

  it('HALF_PACK: picks from the newly opened pack, not older open packs; invalid compositions → 409', async () => {
    const fx = await fixture();
    await ok(
      a.doc(
        '/pack-openings',
        { locationId: fx.warehouse.id, productId: fx.kids.id, count: 1 },
        fx.owner,
      ),
    );
    const sale = await ok(
      a.doc(
        '/sales',
        wholesale(
          fx,
          [{ productId: fx.kids.id, mode: 'HALF_PACK', items: [{ size: '36', quantity: 2 }] }],
          {
            payments: cash('24000.00'),
          },
        ),
        fx.owner,
      ),
    );
    expect(sale.total).toBe('24000.00');
    const wh = await stockOf(fx, fx.kids.id, fx.warehouse.id);
    expect(wh.openPacks.map((p: { items: unknown }) => p.items)).toEqual([
      ['36', '37', '38', '39'].map((size) => ({ size, quantity: 3 })),
      [
        { size: '36', quantity: 1 },
        { size: '37', quantity: 3 },
        { size: '38', quantity: 3 },
        { size: '39', quantity: 3 },
      ],
    ]);

    const bad = await a.doc(
      '/sales',
      wholesale(fx, [
        { productId: fx.kids.id, mode: 'HALF_PACK', items: [{ size: '36', quantity: 4 }] },
      ]),
      fx.owner,
    );
    expectProblem(bad, 409, 'HALF_PACK_INVALID');
    const whole = await a.doc(
      '/sales',
      wholesale(fx, [
        {
          productId: fx.kids.id,
          mode: 'HALF_PACK',
          items: ['36', '37', '38', '39'].map((size) => ({ size, quantity: 3 })),
        },
      ]),
      fx.owner,
    );
    expectProblem(whole, 409, 'HALF_PACK_INVALID');
    const qty = await a.doc(
      '/sales',
      wholesale(fx, [{ productId: fx.kids.id, mode: 'HALF_PACK', quantity: 1 }]),
      fx.owner,
    );
    expectProblem(qty, 400, 'VALIDATION');
  });

  it('T-04 + FR-SAV-06: 144 000 wholesale, 100 000 cash → customer debt 44 000 in UZS, due date from customer', async () => {
    const fx = await fixture();
    const sale = await ok(
      a.doc(
        '/sales',
        wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }], {
          payments: [
            { method: 'CASH', currency: 'UZS', amount: '60000.00' },
            { method: 'CLICK_PAYME', currency: 'UZS', amount: '40000.00' },
          ],
        }),
        fx.owner,
      ),
    );
    expect(sale).toMatchObject({ total: '144000.00', paid: '100000.00', debt: '44000.00' });
    const due = new Date(Date.parse(`${tashkentDate()}T00:00:00Z`) + 10 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    expect(sale.dueDate).toBe(due);
    expect(sale.receipt.customerBalance).toEqual({
      currency: 'UZS',
      debt: '44000.00',
      advance: '0.00',
    });
    expect(await balanceOf(fx)).toEqual([{ currency: 'UZS', debt: '44000.00', advance: '0.00' }]);
    const ledger = await ctx.prisma.counterpartyLedger.findMany({ where: { documentId: sale.id } });
    expect(ledger).toEqual([
      expect.objectContaining({ customerId: fx.customer.id, kind: 'DEBT', currency: 'UZS' }),
    ]);
    expect(ledger[0].amount.toFixed(2)).toBe('44000.00');

    // Keyingi savdodan keyin birinchi savdoning chekidagi balans o'zgarmaydi (savdo paytidagi holat).
    await ok(
      a.doc(
        '/sales',
        wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }], {
          dueDate: tashkentDate(),
        }),
        fx.owner,
      ),
    );
    expect(await balanceOf(fx)).toEqual([{ currency: 'UZS', debt: '188000.00', advance: '0.00' }]);
    const again = await a.get(`/sales/${sale.id}`, fx.owner).expect(200);
    expect(again.body.receipt.customerBalance.debt).toBe('44000.00');
  });

  it('FR-SAV-10: customer advance is used automatically before debt; overpayment → 409', async () => {
    const fx = await fixture();
    await seedAdvance(fx, '6000.00');
    const body = wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }]);

    const preview = await a
      .post('/sales/preview', { ...body, payments: cash('100000.00') }, fx.owner)
      .expect(200);
    expect(preview.body).toMatchObject({
      total: '144000.00',
      advanceAvailable: '6000.00',
      advanceUsed: '6000.00',
      amountDue: '138000.00',
      paid: '100000.00',
      debt: '38000.00',
      ok: true,
    });

    const over = await a.doc('/sales', { ...body, payments: cash('140000.00') }, fx.owner);
    expectProblem(over, 409, 'PAYMENT_MISMATCH');

    const sale = await ok(a.doc('/sales', { ...body, payments: cash('138000.00') }, fx.owner));
    expect(sale).toMatchObject({ paid: '138000.00', advanceUsed: '6000.00', debt: '0.00' });
    expect(await balanceOf(fx)).toEqual([{ currency: 'UZS', debt: '0.00', advance: '0.00' }]);

    // Avans savdodan katta bo'lsa — qarz yo'q, qolgan avans saqlanadi.
    await seedAdvance(fx, '200000.00');
    const second = await ok(a.doc('/sales', body, fx.owner));
    expect(second).toMatchObject({ advanceUsed: '144000.00', debt: '0.00', paid: '0.00' });
    expect(await balanceOf(fx)).toEqual([{ currency: 'UZS', debt: '0.00', advance: '56000.00' }]);
  });

  it('FR-SAV-02: customer required for wholesale and for any debt; optional for retail cash', async () => {
    const fx = await fixture();
    const line = [{ productId: fx.piece.id, mode: 'PIECE', size: '2', quantity: 1 }];
    await purchasePieces(fx, fx.store.id, '2', 3, '280000.00');
    const noCustomer = await a.doc(
      '/sales',
      {
        saleKind: 'WHOLESALE',
        currency: 'UZS',
        locationId: fx.store.id,
        lines: line,
        payments: cash('300000.00'),
      },
      fx.owner,
    );
    expectProblem(noCustomer, 409, 'CUSTOMER_REQUIRED');
    const credit = await a.doc(
      '/sales',
      {
        saleKind: 'RETAIL',
        currency: 'UZS',
        locationId: fx.store.id,
        lines: line,
        payments: cash('100000.00'),
      },
      fx.owner,
    );
    expectProblem(credit, 409, 'CUSTOMER_REQUIRED');
    const preview = await a
      .post(
        '/sales/preview',
        { saleKind: 'RETAIL', currency: 'UZS', locationId: fx.store.id, lines: line },
        fx.owner,
      )
      .expect(200);
    expect(preview.body).toMatchObject({ customerRequired: true, debt: '350000.00', ok: false });

    const retail = await ok(
      a.doc(
        '/sales',
        {
          saleKind: 'RETAIL',
          currency: 'UZS',
          locationId: fx.store.id,
          lines: line,
          payments: cash('350000.00'),
        },
        fx.owner,
      ),
    );
    expect(retail).toMatchObject({ customerId: null, total: '350000.00', costTotal: '280000.00' });
    expect(retail.lines[0]).toMatchObject({ mode: 'PIECE', size: '2', listPrice: '350000.00' });
  });

  it('FR-SAV-07: line and whole-sale discounts need discount.give; original price, discount, who are stored', async () => {
    const fx = await fixture();
    const body = wholesale(
      fx,
      [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 2, discount: '8000.00' }],
      { discount: '1000.00', payments: cash('279000.00') },
    );
    const sale = await ok(a.doc('/sales', body, fx.owner));
    expect(sale).toMatchObject({
      subtotal: '288000.00',
      discountTotal: '9000.00',
      saleDiscount: '1000.00',
      discountById: fx.owner.userId,
      total: '279000.00',
    });
    expect(sale.lines[0]).toMatchObject({
      listPrice: '144000.00',
      discountAmount: '8000.00',
      discountById: fx.owner.userId,
      amount: '280000.00',
      unitPrice: '140000.00',
    });

    const seller = await colleague(fx, ['sale.create', 'sale.view']);
    const forbidden = await a.doc('/sales', body, seller);
    expectProblem(forbidden, 409, 'DISCOUNT_FORBIDDEN');
    const tooBig = await a.doc(
      '/sales',
      wholesale(fx, [
        { productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1, discount: '144000.01' },
      ]),
      fx.owner,
    );
    expectProblem(tooBig, 400, 'VALIDATION');
    expect(tooBig.body.errors[0].field).toBe('lines.0.discount');
    const numeric = await a.doc(
      '/sales',
      wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }], { discount: 5 }),
      fx.owner,
    );
    expectProblem(numeric, 400, 'VALIDATION');
  });

  it('FR-SAV-08: below-cost warning in preview without exposing cost to users lacking cost.view', async () => {
    const fx = await fixture();
    const body = wholesale(
      fx,
      [
        { productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1, discount: '30000.00' },
        { productId: fx.kids.id, mode: 'UNIT', size: '36', quantity: 1 },
      ],
      { allowPackOpening: true },
    );
    const owner = await a.post('/sales/preview', body, fx.owner).expect(200);
    expect(owner.body.belowCostLines).toEqual([0]);
    expect(owner.body.lines[0]).toMatchObject({
      belowCost: true,
      costAmount: '120000.00',
      amount: '114000.00',
    });
    expect(owner.body.lines[1]).toMatchObject({ belowCost: false, costAmount: '10000.00' });
    expect(owner.body).toMatchObject({ costTotal: '130000.00', profit: '-4000.00' });

    const seller = await colleague(fx, ['sale.create', 'sale.view', 'discount.give', 'pack.open']);
    const res = await a.post('/sales/preview', body, seller).expect(200);
    expect(res.body.belowCostLines).toEqual([0]);
    expect(res.body.lines[0].belowCost).toBe(true);
    expect(res.body.lines[0]).not.toHaveProperty('costAmount');
    expect(res.body).not.toHaveProperty('costTotal');
    expect(res.body).not.toHaveProperty('profit');

    // Ogohlantirish savdoni to'xtatmaydi; cost.view siz javobda tannarx yo'q.
    const sale = await ok(a.doc('/sales', { ...body, payments: cash('126000.00') }, seller));
    expect(sale).not.toHaveProperty('costTotal');
    expect(sale).not.toHaveProperty('profit');
    expect(sale.lines[0]).not.toHaveProperty('costAmount');
    const list = await a.get('/sales', seller).expect(200);
    expect(list.body.items[0]).not.toHaveProperty('profit');
  });

  it('FR-OMB-06: pair sale needing a pack opened — preview reports it, POST needs allowPackOpening and pack.open', async () => {
    const fx = await fixture({ packs: 2 });
    const body = wholesale(fx, [{ productId: fx.kids.id, mode: 'UNIT', size: '36', quantity: 4 }]);
    const before = await docCount(fx);

    const preview = await a.post('/sales/preview', body, fx.owner).expect(200);
    expect(preview.body).toMatchObject({
      total: '48000.00',
      costTotal: '40000.00',
      shortages: [],
      packOpenings: [
        {
          lineIndex: 0,
          productId: fx.kids.id,
          mode: 'UNIT',
          size: '36',
          packs: 2,
          requiresConfirmation: true,
          allowed: true,
        },
      ],
    });
    // Preview hech narsa yozmaydi.
    expect(await docCount(fx)).toBe(before);
    expect((await stockOf(fx, fx.kids.id, fx.warehouse.id)).fullPacks).toBe(2);

    const required = await a.doc('/sales', body, fx.owner);
    expectProblem(required, 409, 'PACK_OPEN_REQUIRED');
    expect(required.body.errors).toEqual([
      expect.objectContaining({ lineIndex: 0, size: '36', packs: 2 }),
    ]);
    const seller = await colleague(fx, ['sale.create', 'sale.view']);
    const forbidden = await a.doc('/sales', { ...body, allowPackOpening: true }, seller);
    expectProblem(forbidden, 409, 'PACK_OPEN_FORBIDDEN');
    const sellerPreview = await a.post('/sales/preview', body, seller).expect(200);
    expect(sellerPreview.body.packOpenings[0].allowed).toBe(false);
    expect(sellerPreview.body.ok).toBe(false);
    expect(await docCount(fx)).toBe(before);

    const sale = await ok(a.doc('/sales', { ...body, allowPackOpening: true }, fx.owner));
    expect(sale).toMatchObject({ total: '48000.00', costTotal: '40000.00' });
    expect(sale.packOpenings).toHaveLength(1);
    const wh = await stockOf(fx, fx.kids.id, fx.warehouse.id);
    expect(wh.fullPacks).toBe(0);
    // FIFO: birinchi ochilgan qadoqdan 3, ikkinchisidan 1 juft 36.
    expect(
      wh.openPacks.map((p: { items: { size: string; quantity: number }[] }) => p.items[0]),
    ).toEqual([
      { size: '37', quantity: 3 },
      { size: '36', quantity: 2 },
    ]);
  });

  it('T-11 + FR-OMB-04: no stock → 409 STOCK_INSUFFICIENT with details, nothing written', async () => {
    const fx = await fixture({ packs: 0 });
    const before = await docCount(fx);
    const res = await a.doc(
      '/sales',
      wholesale(
        fx,
        [
          { productId: fx.piece.id, mode: 'PIECE', size: '2', quantity: 1 },
          { productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 },
          { productId: fx.kids.id, mode: 'UNIT', size: '37', quantity: 2 },
        ],
        { allowPackOpening: true },
      ),
      fx.owner,
    );
    expectProblem(res, 409, 'STOCK_INSUFFICIENT');
    expect(res.body.errors).toEqual([
      { lineIndex: 0, productId: fx.piece.id, size: '2', requested: 1, available: 0 },
      { lineIndex: 1, productId: fx.kids.id, size: '', requested: 1, available: 0 },
      { lineIndex: 2, productId: fx.kids.id, size: '37', requested: 2, available: 0 },
    ]);
    expect(await docCount(fx)).toBe(before);
    expect(await ctx.prisma.customerBalance.count({ where: { customerId: fx.customer.id } })).toBe(
      0,
    );
  });

  it('T-09: two batches 120 000 and 132 000 — one pack sold costs 120 000 (FIFO)', async () => {
    const fx = await fixture({ packs: 0 });
    await purchase(fx, fx.kids.id, 1, '120000.00', {
      documentDate: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    });
    await purchase(fx, fx.kids.id, 1, '132000.00');
    const first = await ok(
      a.doc(
        '/sales',
        wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }]),
        fx.owner,
      ),
    );
    expect(first).toMatchObject({ costTotal: '120000.00', profit: '24000.00' });
    const second = await ok(
      a.doc(
        '/sales',
        wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }]),
        fx.owner,
      ),
    );
    expect(second.costTotal).toBe('132000.00');
  });

  it('T-13: USD batch 10 $/pack at 12 500, sold for 150 000 UZS at 12 800 → cost 128 000, profit 22 000', async () => {
    const owner = await ownerSession(ctx);
    const fx = await setupFixture(ctx, owner);
    const product = await createKidsProduct(owner, {
      priceCurrency: 'UZS',
      wholesalePackPrice: '150000.00',
      retailUnitPrice: '15000.00',
    });
    const p = await purchase(fx, product.id, 1, '10.00', {
      currency: 'USD',
      documentDate: '2026-12-01T10:00:00+05:00',
    });
    expect(p.rate).toBe('12500.0000');
    const customer = await ok(a.post('/customers', { name: uniq('M'), type: 'WHOLESALE' }, owner));
    const sale = await ok(
      a.doc(
        '/sales',
        {
          saleKind: 'WHOLESALE',
          customerId: customer.id,
          currency: 'UZS',
          lines: [{ productId: product.id, mode: 'FULL_PACK', quantity: 1 }],
          payments: cash('150000.00'),
        },
        owner,
      ),
    );
    expect(sale).toMatchObject({
      rate: '12800.0000',
      total: '150000.00',
      costTotal: '128000.00',
      profit: '22000.00',
    });
  });

  it('FR-SAV-06: USD sale converts UZS catalog prices with the document rate; debt in USD; RATE_UNAVAILABLE without rates', async () => {
    const fx = await fixture();
    const sale = await ok(
      a.doc(
        '/sales',
        wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }], {
          currency: 'USD',
          payments: [{ method: 'CASH', currency: 'USD', amount: '10.00' }],
        }),
        fx.owner,
      ),
    );
    // 144 000 / 12 800 = 11.25 $; tannarx 120 000 / 12 800 = 9.375 → 9.38 $.
    expect(sale).toMatchObject({
      currency: 'USD',
      total: '11.25',
      costTotal: '9.38',
      debt: '1.25',
    });
    expect(await balanceOf(fx)).toEqual([{ currency: 'USD', debt: '1.25', advance: '0.00' }]);
    const wrongCurrency = await a.doc(
      '/sales',
      wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }], {
        payments: [{ method: 'CASH', currency: 'USD', amount: '1.00' }],
      }),
      fx.owner,
    );
    expectProblem(wrongCurrency, 400, 'VALIDATION');

    await ctx.prisma.exchangeRate.deleteMany({});
    try {
      const res = await a.doc(
        '/sales',
        wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }]),
        fx.owner,
      );
      expectProblem(res, 409, 'RATE_UNAVAILABLE');
    } finally {
      await seedRate(ctx.prisma, '2020-01-01', '12000');
      await seedRate(ctx.prisma, '2026-12-01', '12500');
      await seedRate(ctx.prisma, tashkentDate(), '12800');
    }
  });

  it('PRICE_REQUIRED when the catalog price for the sale kind is missing; inactive product/customer → 400', async () => {
    const fx = await fixture();
    // API ikkala narxni talab qiladi; narxsiz holat (masalan, eski import) bazada yaratiladi.
    const noPrice = await createKidsProduct(fx.owner);
    await ctx.prisma.product.update({
      where: { id: noPrice.id },
      data: { wholesalePackPrice: null },
    });
    const res = await a.doc(
      '/sales',
      wholesale(fx, [{ productId: noPrice.id, mode: 'FULL_PACK', quantity: 1 }]),
      fx.owner,
    );
    expectProblem(res, 409, 'PRICE_REQUIRED');
    expect(res.body.errors).toEqual([{ lineIndex: 0, productId: noPrice.id }]);

    await a.patch(`/customers/${fx.customer.id}`, { isActive: false }, fx.owner).expect(200);
    const inactive = await a.doc(
      '/sales',
      wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }]),
      fx.owner,
    );
    expectProblem(inactive, 400, 'VALIDATION');
    expect(inactive.body.errors[0].field).toBe('customerId');
    const modeMismatch = await a.doc(
      '/sales',
      {
        saleKind: 'RETAIL',
        currency: 'UZS',
        lines: [{ productId: fx.piece.id, mode: 'UNIT', size: '2', quantity: 1 }],
      },
      fx.owner,
    );
    expectProblem(modeMismatch, 400, 'VALIDATION');
  });

  it('T-12 + NFR-06: two devices selling the last pack at once → one 201, one 409; stock never negative', async () => {
    const fx = await fixture({ packs: 0 });
    const body = wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }], {
      payments: cash('144000.00'),
    });
    for (let round = 0; round < 5; round++) {
      await purchase(fx, fx.kids.id, 1, '120000.00');
      const results = await Promise.all([
        a.doc('/sales', body, fx.owner),
        a.doc('/sales', body, fx.owner),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      const failed = results.find((r) => r.status === 409)!;
      expectProblem(failed, 409, 'STOCK_INSUFFICIENT');
      expect(failed.body.errors[0]).toMatchObject({ requested: 1, available: 0 });
    }
    expect((await stockOf(fx, fx.kids.id, fx.warehouse.id)).fullPacks).toBe(0);
    expect(await ctx.prisma.stockFullPack.count({ where: { quantity: { lt: 0 } } })).toBe(0);
    const sales = await ctx.prisma.document.count({
      where: { companyId: fx.owner.companyId, type: 'SALE' },
    });
    expect(sales).toBe(5);
  });

  it('NFR-06: concurrent sales cannot use the same advance twice', async () => {
    const fx = await fixture();
    await seedAdvance(fx, '144000.00');
    const body = wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }]);
    const [r1, r2] = await Promise.all([
      a.doc('/sales', body, fx.owner),
      a.doc('/sales', body, fx.owner),
    ]);
    expect([r1.status, r2.status]).toEqual([201, 201]);
    const used = [r1.body.advanceUsed, r2.body.advanceUsed].sort();
    expect(used).toEqual(['0.00', '144000.00']);
    expect(await balanceOf(fx)).toEqual([{ currency: 'UZS', debt: '144000.00', advance: '0.00' }]);
  });

  // ───────────────────────────── bekor qilish ─────────────────────────────

  it('FR-SAV-13: cancel reverses stock (pairs back to the open pack), payments, debt and advance', async () => {
    const fx = await fixture({ packs: 1 });
    await seedAdvance(fx, '10000.00');
    const sale = await ok(
      a.doc(
        '/sales',
        wholesale(
          fx,
          [
            {
              productId: fx.kids.id,
              mode: 'HALF_PACK',
              items: [
                { size: '36', quantity: 3 },
                { size: '38', quantity: 2 },
              ],
            },
          ],
          { payments: cash('40000.00') },
        ),
        fx.owner,
      ),
    );
    expect(sale).toMatchObject({
      total: '60000.00',
      advanceUsed: '10000.00',
      paid: '40000.00',
      debt: '10000.00',
    });
    expect(await balanceOf(fx)).toEqual([{ currency: 'UZS', debt: '10000.00', advance: '0.00' }]);

    const cancel = await ok(
      a.doc(`/documents/${sale.id}/cancel`, { note: 'Xato kiritildi' }, fx.owner),
    );
    expect(cancel).toMatchObject({
      type: 'REVERSAL',
      number: `BK-${year}-000001`,
      reversalOfId: sale.id,
      total: '-60000.00',
      costTotal: '-50000.00',
    });
    expect(cancel.payments).toEqual([
      expect.objectContaining({ method: 'CASH', amount: '-40000.00' }),
    ]);
    const after = await a.get(`/sales/${sale.id}`, fx.owner).expect(200);
    expect(after.body).toMatchObject({ status: 'CANCELLED', reversedById: cancel.id });
    expect(await balanceOf(fx)).toEqual([{ currency: 'UZS', debt: '0.00', advance: '10000.00' }]);

    // Juftlar aynan ochilgan qadoqqa qaytdi; to'liq qadoq qayta paydo bo'lmaydi (FR-OMB-07).
    const wh = await stockOf(fx, fx.kids.id, fx.warehouse.id);
    expect(wh.fullPacks).toBe(0);
    expect(wh.openPacks).toHaveLength(1);
    expect(wh.openPacks[0].items).toEqual(
      ['36', '37', '38', '39'].map((size) => ({ size, quantity: 3 })),
    );

    const again = await a.doc(`/documents/${sale.id}/cancel`, { note: 'yana' }, fx.owner);
    expectProblem(again, 409, 'ALREADY_CANCELLED');
  });

  it('FR-SAV-13: cancelling a pair sale that drained an open pack reopens it; full pack sale returns the full pack', async () => {
    const fx = await fixture({ packs: 2 });
    const pairs = await ok(
      a.doc(
        '/sales',
        wholesale(
          fx,
          [
            { productId: fx.kids.id, mode: 'UNIT', size: '36', quantity: 3 },
            { productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 },
          ],
          { allowPackOpening: true },
        ),
        fx.owner,
      ),
    );
    // Ochilgan qadoqda 36 tugadi; qolgan o'lchamlar bor. 37..39 ni ham sotib, qadoqni bo'shatamiz.
    await ok(
      a.doc(
        '/sales',
        wholesale(
          fx,
          ['37', '38', '39'].map((size) => ({
            productId: fx.kids.id,
            mode: 'UNIT',
            size,
            quantity: 3,
          })),
        ),
        fx.owner,
      ),
    );
    const drained = await ctx.prisma.openPack.findFirstOrThrow({
      where: { companyId: fx.owner.companyId },
    });
    expect(drained.status).toBe('EMPTY');
    expect((await stockOf(fx, fx.kids.id, fx.warehouse.id)).fullPacks).toBe(0);

    await ok(a.doc(`/documents/${pairs.id}/cancel`, { note: 'Qaytarildi' }, fx.owner));
    const reopened = await ctx.prisma.openPack.findUniqueOrThrow({ where: { id: drained.id } });
    expect(reopened.status).toBe('OPEN');
    const wh = await stockOf(fx, fx.kids.id, fx.warehouse.id);
    expect(wh.fullPacks).toBe(1);
    expect(wh.openPacks[0].items).toEqual([{ size: '36', quantity: 3 }]);
    // 36 000 + 144 000 qarz bekor qilindi; ikkinchi savdoning 108 000 qarzi qoladi.
    expect(await balanceOf(fx)).toEqual([{ currency: 'UZS', debt: '108000.00', advance: '0.00' }]);
  });

  // ───────────────────────────── ro'yxat, tafsilot, idempotency ─────────────────────────────

  it('GET /sales: cursor pagination and filters (date, kind, customer, location, status); GET /sales/{id} only for sales', async () => {
    const fx = await fixture();
    const w1 = await ok(
      a.doc(
        '/sales',
        wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }], {
          payments: cash('144000.00'),
        }),
        fx.owner,
      ),
    );
    const w2 = await ok(
      a.doc(
        '/sales',
        wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }], {
          payments: cash('144000.00'),
        }),
        fx.owner,
      ),
    );
    await purchasePieces(fx, fx.store.id, '1.5', 2, '150000.00');
    const r1 = await ok(
      a.doc(
        '/sales',
        {
          saleKind: 'RETAIL',
          currency: 'UZS',
          locationId: fx.store.id,
          lines: [{ productId: fx.piece.id, mode: 'PIECE', size: '1.5', quantity: 1 }],
          payments: cash('250000.00'),
        },
        fx.owner,
      ),
    );
    await ok(a.doc(`/documents/${w1.id}/cancel`, { note: 'x' }, fx.owner));

    const all = await a.get('/sales?limit=2', fx.owner).expect(200);
    expect(all.body.items.map((s: { id: string }) => s.id)).toEqual([r1.id, w2.id]);
    expect(all.body.items[1]).toEqual({
      id: w2.id,
      number: `SV-${year}-000002`,
      status: 'POSTED',
      documentDate: expect.any(String),
      saleKind: 'WHOLESALE',
      locationId: fx.warehouse.id,
      customerId: fx.customer.id,
      customerName: expect.any(String),
      currency: 'UZS',
      total: '144000.00',
      profit: '24000.00',
    });
    const next = await a.get(`/sales?limit=2&cursor=${all.body.nextCursor}`, fx.owner).expect(200);
    expect(next.body).toEqual({
      items: [expect.objectContaining({ id: w1.id, status: 'CANCELLED' })],
      nextCursor: null,
    });

    const ids = async (q: string) =>
      (await a.get(`/sales?${q}`, fx.owner).expect(200)).body.items.map(
        (s: { id: string }) => s.id,
      );
    expect(await ids('saleKind=RETAIL')).toEqual([r1.id]);
    expect(await ids(`customerId=${fx.customer.id}`)).toEqual([w2.id, w1.id]);
    expect(await ids(`locationId=${fx.store.id}`)).toEqual([r1.id]);
    expect(await ids('status=CANCELLED')).toEqual([w1.id]);
    expect(await ids(`from=${tashkentDate()}&to=${tashkentDate()}`)).toHaveLength(3);
    expect(await ids('to=2020-01-01')).toEqual([]);
    expectProblem(await a.get('/sales?saleKind=BULK', fx.owner), 400, 'VALIDATION');

    // Boshqa kompaniya savdosi va savdo bo'lmagan hujjat — 404.
    const other = await fixture();
    expectProblem(await a.get(`/sales/${w2.id}`, other.owner), 404, 'NOT_FOUND');
    const qo = await ctx.prisma.document.findFirstOrThrow({
      where: { companyId: fx.owner.companyId, type: 'PURCHASE' },
    });
    expectProblem(await a.get(`/sales/${qo.id}`, fx.owner), 404, 'NOT_FOUND');
    const viewer = await colleague(fx, ['stock.view']);
    expectProblem(await a.get('/sales', viewer), 403, 'FORBIDDEN');
    expectProblem(await a.post('/sales/preview', wholesale(fx, []), viewer), 403, 'FORBIDDEN');
  });

  it('POST /sales requires Idempotency-Key; retries return the same sale; same key + different body → 409', async () => {
    const fx = await fixture();
    const body = wholesale(fx, [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }], {
      payments: cash('144000.00'),
    });
    const missing = await a.doc('/sales', body, fx.owner, null);
    expectProblem(missing, 400, 'VALIDATION');
    const key = randomUUID();
    const first = await ok(a.doc('/sales', body, fx.owner, key));
    const again = await ok(a.doc('/sales', body, fx.owner, key));
    expect(again).toEqual(first);
    expect(
      await ctx.prisma.document.count({ where: { companyId: fx.owner.companyId, type: 'SALE' } }),
    ).toBe(1);
    const reused = await a.doc('/sales', { ...body, note: 'boshqa' }, fx.owner, key);
    expectProblem(reused, 409, 'IDEMPOTENCY_KEY_REUSED');
  });
});
