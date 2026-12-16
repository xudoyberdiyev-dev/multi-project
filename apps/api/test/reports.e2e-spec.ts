import { PermissionCode } from '../src/auth/permissions';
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

/**
 * Sprint 5: hisobotlar (FR-HIS-05..13) va bosh sahifa (S-10) — moslashuv qoidalari:
 * savdo = savdolar − qaytarishlar, qoldiq = harakat jurnali, kassa = Σ to'lovlar,
 * qarzdorlar = Σ CustomerBalance, yetkazib beruvchi qarzi = Σ SupplierBalance.
 *
 * Ssenariy (bugun, kurs 12 800): 4 qadoq × 120 000 kirim (juft 8 000), yetkazib beruvchiga
 * 100 000 naqd; ulgurji 1 qadoq 150 000 (50 000 naqd, 100 000 qarz); chakana 2 juft × 12 000
 * kartaga; ulgurjidan 1 juft qaytarish (10 000, tannarx 8 000); bekor qilingan savdo; 1 qadoq
 * do'konga ko'chirish; 1 juft brak; 10 USD yo'l haqi naqd.
 */
describe('Reports and dashboard (e2e)', () => {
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
    res: Promise<{ status: number; body: any }>,
    status = 201,
  ): Promise<T> {
    const r = await res;
    if (r.status !== status)
      throw new Error(`expected ${status}: ${r.status} ${JSON.stringify(r.body)}`);
    return r.body as T;
  }

  interface Fx extends Fixture {
    customer: { id: string };
    packSale: any;
    retailSale: any;
  }

  async function scenario(): Promise<Fx> {
    const owner = await ownerSession(ctx);
    const fx = await setupFixture(ctx, owner);
    await ok(
      a.put(
        `/products/${fx.packed.id}/prices`,
        { priceCurrency: 'UZS', wholesalePackPrice: '150000.00', retailUnitPrice: '12000.00' },
        owner,
      ),
      200,
    );
    await ok(
      a.doc(
        '/purchases',
        {
          supplierId: fx.supplier.id,
          locationId: fx.warehouse.id,
          currency: 'UZS',
          lines: [
            { productId: fx.packed.id, mode: 'FULL_PACK', quantity: 4, unitPrice: '120000.00' },
          ],
        },
        owner,
      ),
    );
    await ok(
      a.doc(
        '/supplier-payments',
        {
          supplierId: fx.supplier.id,
          currency: 'UZS',
          payments: [{ method: 'CASH', currency: 'UZS', amount: '100000.00' }],
        },
        owner,
      ),
    );
    const customer = await ok(
      a.post(
        '/customers',
        { name: `Mijoz ${Math.random()}`, type: 'WHOLESALE', defaultDueDays: 10 },
        owner,
      ),
    );
    const packSale = await ok(
      a.doc(
        '/sales',
        {
          saleKind: 'WHOLESALE',
          customerId: customer.id,
          locationId: fx.warehouse.id,
          currency: 'UZS',
          lines: [{ productId: fx.packed.id, mode: 'FULL_PACK', quantity: 1 }],
          payments: [{ method: 'CASH', currency: 'UZS', amount: '50000.00' }],
        },
        owner,
      ),
    );
    const retailSale = await ok(
      a.doc(
        '/sales',
        {
          saleKind: 'RETAIL',
          locationId: fx.warehouse.id,
          currency: 'UZS',
          allowPackOpening: true,
          lines: [{ productId: fx.packed.id, mode: 'UNIT', size: '40', quantity: 2 }],
          payments: [{ method: 'CARD', currency: 'UZS', amount: '24000.00' }],
        },
        owner,
      ),
    );
    await ok(
      a.doc(
        '/sale-returns',
        {
          saleId: packSale.id,
          lines: [{ sourceLineId: packSale.lines[0].id, size: '41', quantity: 1 }],
        },
        owner,
      ),
    );
    const cancelled = await ok(
      a.doc(
        '/sales',
        {
          saleKind: 'RETAIL',
          locationId: fx.warehouse.id,
          currency: 'UZS',
          allowPackOpening: true,
          lines: [{ productId: fx.packed.id, mode: 'UNIT', size: '42', quantity: 1 }],
          payments: [{ method: 'CLICK_PAYME', currency: 'UZS', amount: '12000.00' }],
        },
        owner,
      ),
    );
    await ok(a.doc(`/documents/${cancelled.id}/cancel`, { note: 'Xato' }, owner));
    await ok(
      a.doc(
        '/transfers',
        {
          locationId: fx.warehouse.id,
          toLocationId: fx.store.id,
          lines: [{ productId: fx.packed.id, mode: 'FULL_PACK', quantity: 1 }],
        },
        owner,
      ),
    );
    await ok(
      a.doc(
        '/write-offs',
        {
          locationId: fx.warehouse.id,
          writeOffReason: 'DAMAGED',
          lines: [{ productId: fx.packed.id, mode: 'UNIT', size: '41', quantity: 1 }],
        },
        owner,
      ),
    );
    await ok(
      a.doc(
        '/expenses',
        {
          expenseKind: 'TRANSPORT',
          currency: 'USD',
          total: '10.00',
          payments: [{ method: 'CASH', currency: 'USD', amount: '10.00' }],
        },
        owner,
      ),
    );
    return { ...fx, customer, packSale, retailSale };
  }

  const report = (name: string, who: LoggedIn, query = '') =>
    ok(a.get(`/reports/${name}${query ? `?${query}` : ''}`, who), 200);

  async function colleague(fx: Fixture, permissions: PermissionCode[]): Promise<LoggedIn> {
    return login(
      ctx,
      await createCompanyWithUser(ctx.prisma, { companyId: fx.owner.companyId, permissions }),
    );
  }

  let fx: Fx;
  beforeAll(async () => {
    fx = await scenario();
  });

  it('sales (FR-HIS-06): net = sales − returns, cancelled documents excluded, cost and profit', async () => {
    const r = await report('sales', fx.owner, `from=${today}&to=${today}`);
    expect(r).toMatchObject({ name: 'sales', currency: 'UZS', from: today, to: today });
    expect(r.columns.map((c: { key: string }) => c.key)).toEqual([
      'period',
      'salesCount',
      'returnsCount',
      'grossAmount',
      'discount',
      'salesAmount',
      'returnsAmount',
      'netAmount',
      'cost',
      'profit',
    ]);
    expect(r.rows).toEqual([
      {
        period: today,
        salesCount: 2,
        returnsCount: 1,
        grossAmount: '174000.00',
        discount: '0.00',
        salesAmount: '174000.00',
        returnsAmount: '10000.00',
        netAmount: '164000.00',
        cost: '128000.00',
        profit: '36000.00',
      },
    ]);
    expect(r.totals).toMatchObject({ period: 'Jami', netAmount: '164000.00', salesCount: 2 });

    // Moslashuv: hujjatlardan to'g'ridan-to'g'ri yig'indi.
    const docs = await ctx.prisma.document.findMany({
      where: {
        companyId: fx.owner.companyId,
        status: 'POSTED',
        type: { in: ['SALE', 'SALE_RETURN'] },
      },
    });
    const sum = (t: string) =>
      docs.filter((d) => d.type === t).reduce((s, d) => s + Number(d.total), 0);
    expect(Number(r.totals.netAmount)).toBe(sum('SALE') - sum('SALE_RETURN'));

    const retail = await report('sales', fx.owner, `saleKind=RETAIL`);
    expect(retail.rows).toEqual([
      expect.objectContaining({ salesAmount: '24000.00', salesCount: 1 }),
    ]);
    const store = await report('sales', fx.owner, `locationId=${fx.store.id}`);
    expect(store.rows).toEqual([]);
  });

  it('FR-HIS-05/04: USD switch converts each document at its own rate', async () => {
    const r = await report('sales', fx.owner, 'currency=USD');
    const conv = (x: number) => Math.round((x / 12800) * 100) / 100;
    expect(r.currency).toBe('USD');
    expect(r.rows[0]).toMatchObject({
      salesAmount: (conv(150000) + conv(24000)).toFixed(2),
      returnsAmount: conv(10000).toFixed(2),
    });
    const exp = await report('expenses', fx.owner);
    expect(exp.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "Yo'l haqi", count: 1, amount: '128000.00' }),
        expect.objectContaining({ kind: 'Brak', count: 1, amount: '8000.00' }),
      ]),
    );
    const expUsd = await report('expenses', fx.owner, 'currency=USD');
    expect(expUsd.rows).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: "Yo'l haqi", amount: '10.00' })]),
    );
  });

  it('stock (FR-HIS-07) equals the movement journal; movements closing equals stock', async () => {
    const r = await report('stock', fx.owner);
    expect(r.from).toBeNull();
    const moves = await ctx.prisma.stockMovement.groupBy({
      by: ['locationId', 'form', 'size'],
      where: { companyId: fx.owner.companyId, productId: fx.packed.id },
      _sum: { quantity: true },
    });
    const locName = async (id: string) =>
      (await ctx.prisma.location.findUniqueOrThrow({ where: { id } })).name;
    const fromJournal: Record<string, number> = {};
    for (const m of moves) {
      const q = m._sum.quantity ?? 0;
      if (q === 0) continue;
      const form = { FULL_PACK: "To'liq qadoq", OPEN_PACK_UNIT: 'Ochiq qadoq', PIECE: 'Dona' }[
        m.form
      ];
      fromJournal[`${await locName(m.locationId)}|${form}|${m.size}`] = q;
    }
    const fromReport = Object.fromEntries(
      r.rows.map((x: any) => [`${x.location}|${x.form}|${x.size}`, x.quantity]),
    );
    expect(fromReport).toEqual(fromJournal);
    // 60 − 15 − 2 + 1 − 1 = 43 juft (do'konda 15, omborda 28).
    expect(r.totals.units).toBe(43);
    expect(r.totals.costValue).toBe('344000.00');

    const mv = await report('movements', fx.owner);
    expect(mv.rows).toEqual([
      expect.objectContaining({
        opening: 0,
        purchased: 60,
        purchaseReturned: 0,
        sold: 17,
        returned: 1,
        transferIn: 15,
        transferOut: 15,
        writtenOff: 1,
        closing: 43,
      }),
    ]);
    const row = mv.rows[0];
    expect(
      row.opening +
        row.purchased -
        row.purchaseReturned -
        row.sold +
        row.returned +
        row.transferIn -
        row.transferOut -
        row.writtenOff +
        row.other,
    ).toBe(row.closing);

    const storeOnly = await report('stock', fx.owner, `locationId=${fx.store.id}`);
    expect(storeOnly.totals.units).toBe(15);
    const storeMv = await report('movements', fx.owner, `locationId=${fx.store.id}`);
    expect(storeMv.rows[0]).toMatchObject({ transferIn: 15, transferOut: 0, closing: 15 });
  });

  it('cash (FR-HIS-12) equals Σ payments by method and the dashboard', async () => {
    const r = await report('cash', fx.owner);
    expect(r.rows).toEqual([
      {
        method: 'Naqd',
        opening: '0.00',
        incoming: '50000.00',
        outgoing: '100000.00',
        closing: '-50000.00',
      },
      {
        method: 'Karta',
        opening: '0.00',
        incoming: '24000.00',
        outgoing: '0.00',
        closing: '24000.00',
      },
      // Bekor qilingan savdo: kirim va teskari chiqim (sof 0).
      {
        method: 'Click/Payme',
        opening: '0.00',
        incoming: '12000.00',
        outgoing: '12000.00',
        closing: '0.00',
      },
    ]);
    const pays = await ctx.prisma.payment.groupBy({
      by: ['method', 'currency'],
      where: { companyId: fx.owner.companyId },
      _sum: { amount: true },
    });
    const dash = await ok(a.get('/dashboard', fx.owner), 200);
    for (const p of pays) {
      expect(dash.cashBalances).toContainEqual({
        method: p.method,
        currency: p.currency,
        amount: Number(p._sum.amount).toFixed(2),
      });
    }
    const usd = await report('cash', fx.owner, 'currency=USD');
    expect(usd.totals.closing).toBe('-10.00');
    // Davr bilan: ertangi kun — hamma narsa boshlang'ichda.
    const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000)
      .toISOString()
      .slice(0, 10);
    const later = await report('cash', fx.owner, `from=${tomorrow}&to=${tomorrow}`);
    expect(later.totals).toMatchObject({
      opening: '-26000.00',
      incoming: '0.00',
      closing: '-26000.00',
    });
  });

  it('debtors, top customers and supplier debts reconcile with balances', async () => {
    const debtors = await report('debtors', fx.owner);
    const balances = await ctx.prisma.customerBalance.findMany({
      where: { companyId: fx.owner.companyId, currency: 'UZS' },
    });
    const total = balances.reduce((s, b) => s + Number(b.debt), 0);
    expect(Number(debtors.totals.debt)).toBe(total);
    expect(debtors.rows).toEqual([
      expect.objectContaining({ type: 'Ulgurji', debt: '90000.00', overdueDebt: '0.00' }),
    ]);
    expect(await report('debtors', fx.owner, 'overdueOnly=true')).toMatchObject({ rows: [] });

    const top = await report('top-customers', fx.owner);
    expect(top.rows).toEqual([
      expect.objectContaining({
        rank: 1,
        salesCount: 1,
        salesAmount: '150000.00',
        returnsAmount: '10000.00',
        netAmount: '140000.00',
        profit: '28000.00',
      }),
    ]);

    const sup = await report('supplier-debts', fx.owner);
    const sb = await ctx.prisma.supplierBalance.findMany({
      where: { companyId: fx.owner.companyId, currency: 'UZS' },
    });
    expect(sup.totals.debt).toBe(sb.reduce((s, b) => s + Number(b.debt), 0).toFixed(2));
    expect(sup.rows).toEqual([
      expect.objectContaining({ debt: '380000.00', lastPurchaseDate: today }),
    ]);
  });

  it('product profit (FR-HIS-09) equals the sales report totals', async () => {
    const pp = await report('product-profit', fx.owner);
    const sales = await report('sales', fx.owner);
    expect(pp.rows).toEqual([
      expect.objectContaining({
        units: 16,
        revenue: '164000.00',
        cost: '128000.00',
        profit: '36000.00',
      }),
    ]);
    expect(pp.totals.revenue).toBe(sales.totals.netAmount);
    expect(pp.totals.cost).toBe(sales.totals.cost);
  });

  it('cost and profit columns are hidden without cost.view; write-offs too', async () => {
    const viewer = await colleague(fx, ['report.view']);
    const r = await report('sales', viewer);
    const keys = r.columns.map((c: { key: string }) => c.key);
    expect(keys).not.toContain('cost');
    expect(keys).not.toContain('profit');
    expect(Object.keys(r.rows[0])).not.toContain('profit');
    expect(Object.keys(r.totals)).not.toContain('cost');
    const stock = await report('stock', viewer);
    expect(stock.columns.map((c: { key: string }) => c.key)).not.toContain('costValue');
    const exp = await report('expenses', viewer);
    expect(exp.rows.map((x: { kind: string }) => x.kind)).toEqual(["Yo'l haqi"]);

    const noPerm = await colleague(fx, ['sale.view']);
    expectProblem(await a.get('/reports/sales', noPerm), 403, 'FORBIDDEN');
    expectProblem(await a.get('/dashboard', noPerm), 403, 'FORBIDDEN');
    const dash = await ok(a.get('/dashboard', await colleague(fx, ['dashboard.view'])), 200);
    expect(dash.profitToday).toBeUndefined();
  });

  it('unknown report is 409 REPORT_UNKNOWN; bad period is 400', async () => {
    expectProblem(await a.get('/reports/nope', fx.owner), 409, 'REPORT_UNKNOWN');
    expectProblem(
      await a.get('/reports/sales?from=2026-02-01&to=2026-01-01', fx.owner),
      400,
      'VALIDATION',
    );
    expectProblem(await a.get('/reports/sales?currency=EUR', fx.owner), 400, 'VALIDATION');
  });

  it('dashboard (S-10): sales and profit today, overdue debts, low stock, rate', async () => {
    let dash = await ok(a.get('/dashboard', fx.owner), 200);
    expect(dash).toMatchObject({
      date: today,
      salesToday: [
        { currency: 'UZS', total: '164000.00', count: 2 },
        { currency: 'USD', total: '0.00', count: 0 },
      ],
      profitToday: [
        { currency: 'UZS', amount: '36000.00' },
        { currency: 'USD', amount: '0.00' },
      ],
      overdueDebts: { count: 0 },
      // Do'konda 15 juft < minStock 20.
      lowStockCount: 1,
      rate: expect.objectContaining({ date: today, rate: '12800.0000', isStale: false }),
    });
    expect(dash.cashBalances).toHaveLength(6);

    await ctx.prisma.counterpartyLedger.updateMany({
      where: { documentId: fx.packSale.id, kind: 'DEBT' },
      data: { dueDate: new Date('2020-01-15T00:00:00.000Z') },
    });
    dash = await ok(a.get('/dashboard', fx.owner), 200);
    expect(dash.overdueDebts).toEqual({
      count: 1,
      totals: [
        { currency: 'UZS', amount: '90000.00' },
        { currency: 'USD', amount: '0.00' },
      ],
    });
    const overdue = await report('debtors', fx.owner, 'overdueOnly=true');
    expect(overdue.rows).toEqual([
      expect.objectContaining({ overdueDebt: '90000.00', oldestDueDate: '2020-01-15' }),
    ]);
  });
});
