import { PermissionCode } from '../src/auth/permissions';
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
 * Sprint 4: mijozdan to'lov, avans, qarz tuzatish, muddati o'tgan qarz, kartochka va lentalar
 * (FR-MIJ-02..09), qaytarish va almashtirish (FR-QAY-01..05, -07), yetkazib beruvchi bilan
 * hisob-kitob (FR-XAR-07..11) — qabul ssenariylari T-05..T-08 (docs/design/02-prd-frd.md).
 *
 * "Bolalar 36–39": 12 juft (har o'lchamdan 3), xarid 120 000/qadoq (juft 10 000),
 * ulgurji qadoq 144 000 (juft 12 000), chakana juft 15 000. Kurs bugun 12 800.
 */
describe('Customers, returns, supplier settlement (e2e)', () => {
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

  interface Fx extends Fixture {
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

  async function fixture(packs = 5): Promise<Fx> {
    const owner = await ownerSession(ctx);
    const fx = await setupFixture(ctx, owner);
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
    const kids = await ok(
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
    await ok(
      a.put(
        `/products/${kids.id}/prices`,
        { priceCurrency: 'UZS', wholesalePackPrice: '144000.00', retailUnitPrice: '15000.00' },
        owner,
      ),
      200,
    );
    if (packs > 0) await purchase(fx, kids.id, packs);
    const customer = await ok(
      a.post('/customers', { name: uniq('Mijoz'), type: 'WHOLESALE', defaultDueDays: 10 }, owner),
    );
    return { ...fx, kids, customer };
  }

  async function purchase(fx: Fixture, productId: string, quantity: number, extra: object = {}) {
    return ok(
      a.doc(
        '/purchases',
        {
          supplierId: fx.supplier.id,
          locationId: fx.warehouse.id,
          currency: 'UZS',
          lines: [{ productId, mode: 'FULL_PACK', quantity, unitPrice: '120000.00' }],
          ...extra,
        },
        fx.owner,
      ),
    );
  }

  const sell = (fx: Fx, lines: object[], extra: Record<string, unknown> = {}) =>
    ok(
      a.doc(
        '/sales',
        {
          saleKind: 'WHOLESALE',
          customerId: fx.customer.id,
          currency: 'UZS',
          allowPackOpening: true,
          lines,
          ...extra,
        },
        fx.owner,
      ),
    );
  const packs = (fx: Fx, quantity: number) => ({
    productId: fx.kids.id,
    mode: 'FULL_PACK',
    quantity,
  });
  const pairs = (fx: Fx, size: string, quantity: number) => ({
    productId: fx.kids.id,
    mode: 'UNIT',
    size,
    quantity,
  });
  const cash = (amount: string, currency = 'UZS') => [{ method: 'CASH', currency, amount }];

  const pay = (fx: Fx, amount: string, extra: Record<string, unknown> = {}) =>
    a.doc(
      '/customer-payments',
      { customerId: fx.customer.id, currency: 'UZS', payments: cash(amount), ...extra },
      fx.owner,
    );

  const card = async (fx: Fx, who: LoggedIn = fx.owner) =>
    (await a.get(`/customers/${fx.customer.id}`, who).expect(200)).body;
  const balance = async (fx: Fx, currency = 'UZS') => {
    const b = (await card(fx)).balances.find((x: { currency: string }) => x.currency === currency);
    return b ? { debt: b.debt, advance: b.advance } : { debt: '0.00', advance: '0.00' };
  };
  const stockOf = async (fx: Fixture, productId: string, locationId = fx.warehouse.id) =>
    (await a.get(`/stock/products/${productId}?locationId=${locationId}`, fx.owner).expect(200))
      .body;
  const supplierDebt = async (fx: Fixture) =>
    (await a.get(`/suppliers/${fx.supplier.id}`, fx.owner).expect(200)).body.balances;

  async function colleague(fx: Fixture, permissions: PermissionCode[]): Promise<LoggedIn> {
    return login(
      ctx,
      await createCompanyWithUser(ctx.prisma, { companyId: fx.owner.companyId, permissions }),
    );
  }

  /** Qarz yozuvlari muddatini o'tgan kunga suradi (API o'tgan muddatni qabul qilmaydi). */
  async function makeOverdue(documentId: string, date = '2020-01-15') {
    await ctx.prisma.counterpartyLedger.updateMany({
      where: { documentId, kind: 'DEBT' },
      data: { dueDate: new Date(`${date}T00:00:00.000Z`) },
    });
  }

  // ───────────────────────────── mijozdan to'lov ─────────────────────────────

  it('T-05 / FR-MIJ-05: 100 USD debt paid with 640 000 UZS at 12 800 leaves 50 USD; rate stored', async () => {
    const fx = await fixture(0);
    const adj = await ok(
      a.doc(
        '/debt-adjustments',
        {
          customerId: fx.customer.id,
          currency: 'USD',
          amount: '100.00',
          note: "Eski qarz ko'chirildi",
        },
        fx.owner,
      ),
    );
    expect(adj).toMatchObject({
      type: 'DEBT_ADJUSTMENT',
      number: `QZ-${year}-000001`,
      currency: 'USD',
      total: '100.00',
    });
    expect(await balance(fx, 'USD')).toEqual({ debt: '100.00', advance: '0.00' });

    const payment = await ok(
      a.doc(
        '/customer-payments',
        {
          customerId: fx.customer.id,
          currency: 'USD',
          payments: cash('640000.00', 'UZS'),
          note: "So'mda to'ladi",
        },
        fx.owner,
      ),
    );
    expect(payment).toMatchObject({
      type: 'CUSTOMER_PAYMENT',
      number: `MT-${year}-000001`,
      currency: 'USD',
      rate: '12800.0000',
      total: '50.00',
    });
    expect(payment.payments).toEqual([
      expect.objectContaining({ method: 'CASH', currency: 'UZS', amount: '640000.00' }),
    ]);
    expect(payment.ledger).toEqual([
      expect.objectContaining({
        kind: 'DEBT',
        currency: 'USD',
        amount: '-50.00',
        paidCurrency: 'UZS',
        paidAmount: '640000.00',
        conversionRate: '12800.0000',
      }),
    ]);
    expect(await balance(fx, 'USD')).toEqual({ debt: '50.00', advance: '0.00' });
    expect(await balance(fx, 'UZS')).toEqual({ debt: '0.00', advance: '0.00' });

    // Ledger lentasi (S-41): eng yangisi birinchi, hujjat raqami bilan.
    const ledger = (await a.get(`/customers/${fx.customer.id}/ledger`, fx.owner).expect(200)).body;
    expect(ledger.items.map((e: any) => [e.documentType, e.amount])).toEqual([
      ['CUSTOMER_PAYMENT', '-50.00'],
      ['DEBT_ADJUSTMENT', '100.00'],
    ]);
    expect(ledger.items[0]).toMatchObject({
      documentNumber: payment.number,
      paidCurrency: 'UZS',
      conversionRate: '12800.0000',
    });
  });

  it('T-06: customer with 44 000 debt pays 50 000 — debt 0, advance 6 000, used by the next sale', async () => {
    const fx = await fixture(2);
    await sell(fx, [packs(fx, 1)], { payments: cash('100000.00') });
    expect(await balance(fx)).toEqual({ debt: '44000.00', advance: '0.00' });
    await ok(pay(fx, '50000.00'));
    expect(await balance(fx)).toEqual({ debt: '0.00', advance: '6000.00' });
    const next = await sell(fx, [packs(fx, 1)], { payments: cash('138000.00') });
    expect(next).toMatchObject({ advanceUsed: '6000.00', debt: '0.00' });
    expect(await balance(fx)).toEqual({ debt: '0.00', advance: '0.00' });
  });

  it('FR-MIJ-04/06: oldest credit sale is paid first; overpayment becomes advance used by the next sale', async () => {
    const fx = await fixture();
    const s1 = await sell(fx, [packs(fx, 1)]);
    const s2 = await sell(fx, [packs(fx, 1)]);
    expect(await balance(fx)).toEqual({ debt: '288000.00', advance: '0.00' });

    const p1 = await ok(pay(fx, '200000.00'));
    const debits = await ctx.prisma.counterpartyLedger.findMany({
      where: { documentId: { in: [s1.id, s2.id] }, kind: 'DEBT' },
    });
    const allocated = async (docId: string) => {
      const d = debits.find((x) => x.documentId === docId)!;
      const rows = await ctx.prisma.debtAllocation.findMany({ where: { debitEntryId: d.id } });
      return rows.reduce((s, r) => s + Number(r.amount), 0);
    };
    expect(await allocated(s1.id)).toBe(144000);
    expect(await allocated(s2.id)).toBe(56000);
    expect(p1.ledger).toEqual([expect.objectContaining({ kind: 'DEBT', amount: '-200000.00' })]);

    const p2 = await ok(pay(fx, '100000.00'));
    expect(p2.ledger).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'DEBT', amount: '-88000.00' }),
        expect.objectContaining({ kind: 'ADVANCE', amount: '12000.00' }),
      ]),
    );
    expect(await balance(fx)).toEqual({ debt: '0.00', advance: '12000.00' });

    // Keyingi savdo avansni avtomatik ishlatadi (FR-SAV-10).
    const s3 = await sell(fx, [packs(fx, 1)]);
    expect(s3).toMatchObject({ advanceUsed: '12000.00', debt: '132000.00' });
    expect(await balance(fx)).toEqual({ debt: '132000.00', advance: '0.00' });

    // FR-MIJ-08: ikkinchi to'lovni bekor qilish — 100 000 qarz qaytadi, pul kassadan teskari.
    const rev = await ok(a.doc(`/documents/${p2.id}/cancel`, { note: 'Xato' }, fx.owner));
    expect(rev).toMatchObject({ type: 'REVERSAL', reversalOfId: p2.id, total: '-100000.00' });
    expect(rev.payments).toEqual([expect.objectContaining({ amount: '-100000.00' })]);
    expect(await balance(fx)).toEqual({ debt: '232000.00', advance: '0.00' });
    expectProblem(
      await a.doc(`/documents/${p2.id}/cancel`, { note: 'yana' }, fx.owner),
      409,
      'ALREADY_CANCELLED',
    );
  });

  it('FR-MIJ-08: cancelling a payment that created advance takes the advance back first', async () => {
    const fx = await fixture(0);
    const p = await ok(pay(fx, '50000.00'));
    expect(await balance(fx)).toEqual({ debt: '0.00', advance: '50000.00' });
    await ok(a.doc(`/documents/${p.id}/cancel`, { note: 'Xato' }, fx.owner));
    expect(await balance(fx)).toEqual({ debt: '0.00', advance: '0.00' });
  });

  it('customer payment: validation, idempotency and permissions', async () => {
    const fx = await fixture(0);
    expectProblem(await pay(fx, '0.00'), 400, 'VALIDATION');
    expectProblem(
      await a.doc(
        '/customer-payments',
        { customerId: fx.customer.id, currency: 'UZS', payments: [] },
        fx.owner,
      ),
      400,
      'VALIDATION',
    );
    expectProblem(
      await a.doc(
        '/customer-payments',
        { customerId: fx.customer.id, currency: 'UZS', payments: cash('1.00') },
        fx.owner,
        null,
      ),
      400,
      'VALIDATION',
    );

    const key = `pay-${Date.now()}`;
    const body = { customerId: fx.customer.id, currency: 'UZS', payments: cash('10000.00') };
    const first = await ok(a.doc('/customer-payments', body, fx.owner, key));
    const again = await ok(a.doc('/customer-payments', body, fx.owner, key));
    expect(again.id).toBe(first.id);
    expect(await balance(fx)).toEqual({ debt: '0.00', advance: '10000.00' });
    expectProblem(
      await a.doc('/customer-payments', { ...body, payments: cash('20000.00') }, fx.owner, key),
      409,
      'IDEMPOTENCY_KEY_REUSED',
    );

    const viewer = await colleague(fx, ['customer.view']);
    expectProblem(await a.doc('/customer-payments', body, viewer), 403, 'FORBIDDEN');
    expectProblem(
      await a.doc('/debt-adjustments', { ...body, amount: '1.00', note: 'x' }, viewer),
      403,
      'FORBIDDEN',
    );
  });

  // ───────────────────────────── tuzatish, muddat, kartochka ─────────────────────────────

  it('FR-MIJ-07: adjustment needs a reason; negative adjustment lowers debt, the rest becomes advance', async () => {
    const fx = await fixture();
    await sell(fx, [packs(fx, 1)]);
    const base = { customerId: fx.customer.id, currency: 'UZS' };
    expectProblem(
      await a.doc('/debt-adjustments', { ...base, amount: '-1000.00' }, fx.owner),
      409,
      'NOTE_REQUIRED',
    );
    expectProblem(
      await a.doc('/debt-adjustments', { ...base, amount: '0.00', note: 'x' }, fx.owner),
      400,
      'VALIDATION',
    );
    const adj = await ok(
      a.doc('/debt-adjustments', { ...base, amount: '-150000.00', note: 'Kelishuv' }, fx.owner),
    );
    expect(adj).toMatchObject({ total: '-150000.00', note: 'Kelishuv' });
    expect(await balance(fx)).toEqual({ debt: '0.00', advance: '6000.00' });
    await ok(
      a.doc('/debt-adjustments', { ...base, amount: '10000.00', note: 'Qaytadan' }, fx.owner),
    );
    expect(await balance(fx)).toEqual({ debt: '4000.00', advance: '0.00' });
  });

  it('FR-MIJ-02/03/09: overdue debt, card totals with profit only for cost.view, list by debt, timeline', async () => {
    const fx = await fixture();
    const s1 = await sell(fx, [packs(fx, 1)]);
    await sell(fx, [packs(fx, 1)], { payments: cash('144000.00') });
    await makeOverdue(s1.id);
    await ok(pay(fx, '44000.00'));

    const c = await card(fx);
    expect(c.balances).toEqual([
      {
        currency: 'UZS',
        debt: '100000.00',
        advance: '0.00',
        overdueDebt: '100000.00',
        oldestDueDate: '2020-01-15',
      },
    ]);
    // 2 qadoq × 144 000, tannarx 2 × 120 000.
    expect(c.totals).toEqual([
      { currency: 'UZS', salesTotal: '288000.00', returnsTotal: '0.00', profit: '48000.00' },
    ]);
    const viewer = await colleague(fx, ['customer.view']);
    expect((await card(fx, viewer)).totals[0]).not.toHaveProperty('profit');

    // Ro'yxatda balanslar; sort=debt — qarzi katta birinchi.
    const other = await ok(
      a.post('/customers', { name: uniq('Kam qarzdor'), type: 'WHOLESALE' }, fx.owner),
    );
    await ok(
      a.doc(
        '/debt-adjustments',
        { customerId: other.id, currency: 'USD', amount: '5.00', note: 'test' }, // 64 000 so'm
        fx.owner,
      ),
    );
    const list = (await a.get('/customers?sort=debt&limit=2', fx.owner).expect(200)).body;
    expect(list.items.map((x: { id: string }) => x.id)).toEqual([fx.customer.id, other.id]);
    expect(list.items[0].balances[0]).toMatchObject({
      debt: '100000.00',
      overdueDebt: '100000.00',
    });
    expectProblem(await a.get('/customers?sort=foo', fx.owner), 400, 'VALIDATION');

    // Lenta: savdolar (naqd ham), to'lov — sana bo'yicha, eng yangisi birinchi, kursor bilan.
    const t1 = (await a.get(`/customers/${fx.customer.id}/timeline?limit=2`, fx.owner).expect(200))
      .body;
    expect(t1.items.map((x: { type: string }) => x.type)).toEqual(['CUSTOMER_PAYMENT', 'SALE']);
    expect(t1.items[0]).toMatchObject({
      debtChange: [{ currency: 'UZS', amount: '-44000.00' }],
      payments: [{ method: 'CASH', currency: 'UZS', amount: '44000.00' }],
    });
    expect(t1.items[1]).toMatchObject({ debtChange: [], total: '144000.00' });
    const t2 = (
      await a
        .get(`/customers/${fx.customer.id}/timeline?limit=2&cursor=${t1.nextCursor}`, fx.owner)
        .expect(200)
    ).body;
    expect(t2.items.map((x: { documentId: string }) => x.documentId)).toEqual([s1.id]);
    expect(t2.nextCursor).toBeNull();

    const stranger = await ownerSession(ctx);
    expectProblem(await a.get(`/customers/${fx.customer.id}/ledger`, stranger), 404, 'NOT_FOUND');
  });

  // ───────────────────────────── savdoni bekor qilish ─────────────────────────────

  it('Sprint 3 item: cancelling a partly paid sale moves the paid part to other debts, then advance', async () => {
    const fx = await fixture();
    const s1 = await sell(fx, [packs(fx, 1)]);
    const s2 = await sell(fx, [packs(fx, 1)]);
    await ok(pay(fx, '100000.00')); // s1 ga
    expect(await balance(fx)).toEqual({ debt: '188000.00', advance: '0.00' });

    await ok(a.doc(`/documents/${s1.id}/cancel`, { note: 'Xato' }, fx.owner));
    // s1 ning to'lanmagan 44 000 i yopiladi, to'langan 100 000 s2 qarzini kamaytiradi.
    expect(await balance(fx)).toEqual({ debt: '44000.00', advance: '0.00' });

    await ok(a.doc(`/documents/${s2.id}/cancel`, { note: 'Xato' }, fx.owner));
    expect(await balance(fx)).toEqual({ debt: '0.00', advance: '100000.00' });

    // To'lovni bekor qilsak — avans yo'qoladi, qarz qolmaydi.
    const payment = await ctx.prisma.document.findFirstOrThrow({
      where: { customerId: fx.customer.id, type: 'CUSTOMER_PAYMENT' },
    });
    await ok(a.doc(`/documents/${payment.id}/cancel`, { note: 'Xato' }, fx.owner));
    expect(await balance(fx)).toEqual({ debt: '0.00', advance: '0.00' });
  });

  // ───────────────────────────── qaytarish ─────────────────────────────

  it('T-07 / FR-QAY-01..03: pairs return to an open pack, debt reduced at sold price; then the rest of the pack', async () => {
    const fx = await fixture(2);
    const sale = await sell(fx, [packs(fx, 1)]);
    const lineId = sale.lines[0].id;

    const r1 = await ok(
      a.doc(
        '/sale-returns',
        { saleId: sale.id, lines: [{ sourceLineId: lineId, size: '36', quantity: 2 }] },
        fx.owner,
      ),
    );
    expect(r1).toMatchObject({
      type: 'SALE_RETURN',
      number: `QT-${year}-000001`,
      relatedDocId: sale.id,
      total: '24000.00',
      costTotal: '20000.00',
    });
    expect(r1.lines).toEqual([
      expect.objectContaining({
        mode: 'UNIT',
        size: '36',
        quantity: 2,
        amount: '24000.00',
        costAmount: '20000.00',
        sourceLineId: lineId,
        isIncoming: true,
      }),
    ]);
    expect(r1.ledger).toEqual([expect.objectContaining({ kind: 'DEBT', amount: '-24000.00' })]);
    expect(await balance(fx)).toEqual({ debt: '120000.00', advance: '0.00' });

    let wh = await stockOf(fx, fx.kids.id);
    expect(wh.fullPacks).toBe(1);
    expect(wh.openPacks).toHaveLength(1);
    expect(wh.openPacks[0].items).toEqual([{ size: '36', quantity: 2 }]);
    const op = await ctx.prisma.openPack.findFirstOrThrow({
      where: { companyId: fx.owner.companyId, status: 'OPEN' },
    });
    expect(op.origin).toBe('RETURN');

    // Qadoq "buzildi": endi butun qadoq qaytmaydi; 36 dan faqat 1 juft qoldi.
    const tooMuch = await a.doc(
      '/sale-returns',
      {
        saleId: sale.id,
        lines: [
          { sourceLineId: lineId, quantity: 1 },
          { sourceLineId: lineId, size: '36', quantity: 2 },
        ],
      },
      fx.owner,
    );
    expectProblem(tooMuch, 409, 'RETURN_EXCEEDS_SALE');
    expect(tooMuch.body.errors).toEqual([
      { lineIndex: 0, sourceLineId: lineId, size: '', requested: 1, available: 0 },
      { lineIndex: 1, sourceLineId: lineId, size: '36', requested: 2, available: 1 },
    ]);

    // Qolgan 10 juft: qator to'liq qaytadi — summa va tannarx aniq qoldiq.
    const r2 = await ok(
      a.doc(
        '/sale-returns',
        {
          saleId: sale.id,
          lines: [
            { sourceLineId: lineId, size: '36', quantity: 1 },
            { sourceLineId: lineId, size: '37', quantity: 3 },
            { sourceLineId: lineId, size: '38', quantity: 3 },
            { sourceLineId: lineId, size: '39', quantity: 3 },
          ],
        },
        fx.owner,
      ),
    );
    expect(r2).toMatchObject({ total: '120000.00', costTotal: '100000.00' });
    expect(await balance(fx)).toEqual({ debt: '0.00', advance: '0.00' });
    wh = await stockOf(fx, fx.kids.id);
    expect(wh.fullPacks).toBe(1); // ochilgan qadoq to'liq bo'lmaydi
    expect(wh.openPacks[0].items).toEqual(
      ['36', '37', '38', '39'].map((size) => ({ size, quantity: 3 })),
    );
    const c = await card(fx);
    expect(c.totals).toEqual([
      { currency: 'UZS', salesTotal: '0.00', returnsTotal: '144000.00', profit: '0.00' },
    ]);

    // Savdoni bekor qilish — qaytarishlar bor: avval ularni bekor qiling.
    expectProblem(
      await a.doc(`/documents/${sale.id}/cancel`, { note: 'x' }, fx.owner),
      409,
      'HAS_DEPENDENT_DOCUMENTS',
    );
    // Qaytarishni bekor qilish: juftlar qoldiqdan olinadi, qarz qaytadi.
    await ok(a.doc(`/documents/${r2.id}/cancel`, { note: 'Xato' }, fx.owner));
    expect(await balance(fx)).toEqual({ debt: '120000.00', advance: '0.00' });
    expect((await stockOf(fx, fx.kids.id)).openPacks[0].items).toEqual([
      { size: '36', quantity: 2 },
    ]);
  });

  it('FR-QAY-05: whole pack returns to full-pack stock at the discounted price; cash refund + debt deduction', async () => {
    const fx = await fixture(3);
    // 2 qadoq, butun savdo chegirmasi 8 000 → har qadoq 140 000.
    const sale = await sell(fx, [packs(fx, 2)], {
      discount: '8000.00',
      payments: cash('100000.00'),
    });
    expect(await balance(fx)).toEqual({ debt: '180000.00', advance: '0.00' });
    expect((await stockOf(fx, fx.kids.id)).fullPacks).toBe(1);

    expectProblem(
      await a.doc(
        '/sale-returns',
        {
          saleId: sale.id,
          lines: [{ sourceLineId: sale.lines[0].id, quantity: 1 }],
          payments: cash('140000.01'),
        },
        fx.owner,
      ),
      409,
      'PAYMENT_MISMATCH',
    );
    const r = await ok(
      a.doc(
        '/sale-returns',
        {
          saleId: sale.id,
          lines: [{ sourceLineId: sale.lines[0].id, quantity: 1 }],
          payments: cash('40000.00'),
        },
        fx.owner,
      ),
    );
    expect(r).toMatchObject({ total: '140000.00', costTotal: '120000.00' });
    expect(r.lines[0]).toMatchObject({ mode: 'FULL_PACK', quantity: 1, amount: '140000.00' });
    expect(r.payments).toEqual([expect.objectContaining({ amount: '-40000.00' })]);
    expect(await balance(fx)).toEqual({ debt: '80000.00', advance: '0.00' });
    expect((await stockOf(fx, fx.kids.id)).fullPacks).toBe(2);

    // Qolgan qadoq: qarz 80 000 dan oshgan 60 000 avansga o'tadi.
    await ok(
      a.doc(
        '/sale-returns',
        { saleId: sale.id, lines: [{ sourceLineId: sale.lines[0].id, quantity: 1 }] },
        fx.owner,
      ),
    );
    expect(await balance(fx)).toEqual({ debt: '0.00', advance: '60000.00' });
    expectProblem(
      await a.doc(
        '/sale-returns',
        { saleId: sale.id, lines: [{ sourceLineId: sale.lines[0].id, size: '36', quantity: 1 }] },
        fx.owner,
      ),
      409,
      'RETURN_EXCEEDS_SALE',
    );
  });

  it('FR-QAY-01: retail cash sale without a customer is refunded in full; wrong line/sale rejected', async () => {
    const fx = await fixture(1);
    const sale = await ok(
      a.doc(
        '/sales',
        {
          saleKind: 'RETAIL',
          locationId: fx.warehouse.id,
          currency: 'UZS',
          allowPackOpening: true,
          lines: [pairs(fx, '37', 2)],
          payments: cash('30000.00'),
        },
        fx.owner,
      ),
    );
    const line = { sourceLineId: sale.lines[0].id, quantity: 1 };
    expectProblem(
      await a.doc('/sale-returns', { saleId: sale.id, lines: [line] }, fx.owner),
      409,
      'PAYMENT_MISMATCH',
    );
    const r = await ok(
      a.doc(
        '/sale-returns',
        { saleId: sale.id, lines: [line], payments: cash('15000.00') },
        fx.owner,
      ),
    );
    expect(r).toMatchObject({ total: '15000.00', customerId: null });

    expectProblem(
      await a.doc(
        '/sale-returns',
        { saleId: sale.id, lines: [{ sourceLineId: r.lines[0].id, quantity: 1 }] },
        fx.owner,
      ),
      400,
      'VALIDATION',
    );
    expectProblem(
      await a.doc('/sale-returns', { saleId: r.id, lines: [line] }, fx.owner),
      400,
      'VALIDATION',
    );
    expectProblem(
      await a.doc(
        '/sale-returns',
        { saleId: sale.id, lines: [{ ...line, size: '38' }], payments: cash('15000.00') },
        fx.owner,
      ),
      400,
      'VALIDATION',
    );
    const seller = await colleague(fx, ['sale.create']);
    expectProblem(
      await a.doc('/sale-returns', { saleId: sale.id, lines: [line] }, seller),
      403,
      'FORBIDDEN',
    );
  });

  it('FR-QAY-01/02: half-pack and piece lines are returned per size; returned stock re-enters at batch cost', async () => {
    const fx = await fixture(1);
    await ok(
      a.doc(
        '/purchases',
        {
          supplierId: fx.supplier.id,
          locationId: fx.warehouse.id,
          currency: 'UZS',
          lines: [
            {
              productId: fx.piece.id,
              mode: 'PIECE',
              size: '2',
              quantity: 3,
              unitPrice: '250000.00',
            },
          ],
        },
        fx.owner,
      ),
    );
    const sale = await sell(fx, [
      {
        productId: fx.kids.id,
        mode: 'HALF_PACK',
        items: [
          { size: '36', quantity: 2 },
          { size: '37', quantity: 1 },
        ],
      },
      { productId: fx.piece.id, mode: 'PIECE', size: '2', quantity: 2 },
    ]);
    // 3 juft × 12 000 + 2 × 300 000.
    expect(sale.total).toBe('636000.00');
    const half36 = sale.lines.find((l: any) => l.mode === 'HALF_PACK' && l.size === '36');
    const piece = sale.lines.find((l: any) => l.mode === 'PIECE');

    const r = await ok(
      a.doc(
        '/sale-returns',
        {
          saleId: sale.id,
          lines: [
            { sourceLineId: half36.id, quantity: 2 },
            { sourceLineId: piece.id, quantity: 1 },
          ],
        },
        fx.owner,
      ),
    );
    expect(r).toMatchObject({ total: '324000.00', costTotal: '270000.00' });
    expect(r.lines.map((l: any) => [l.mode, l.size, l.quantity, l.amount])).toEqual([
      ['UNIT', '36', 2, '24000.00'],
      ['PIECE', '2', 1, '300000.00'],
    ]);
    const wh = await stockOf(fx, fx.kids.id);
    expect(wh.openPacks[0].items).toEqual([
      { size: '36', quantity: 3 },
      { size: '37', quantity: 2 },
      { size: '38', quantity: 3 },
      { size: '39', quantity: 3 },
    ]);
    const movement = await ctx.prisma.stockMovement.findFirstOrThrow({
      where: { documentId: r.id, form: 'PIECE' },
    });
    expect(movement.unitCost.toFixed(4)).toBe('250000.0000');
    expectProblem(
      await a.doc(
        '/sale-returns',
        { saleId: sale.id, lines: [{ sourceLineId: half36.id, quantity: 1 }] },
        fx.owner,
      ),
      409,
      'RETURN_EXCEEDS_SALE',
    );
  });

  it('FR-QAY-07: defective goods are returned, then written off by a linked write-off', async () => {
    const fx = await fixture(1);
    const sale = await sell(fx, [packs(fx, 1)]);
    const line = { sourceLineId: sale.lines[0].id, size: '38', quantity: 1, defective: true };

    const noWriteOff = await colleague(fx, ['return.create']);
    expectProblem(
      await a.doc('/sale-returns', { saleId: sale.id, lines: [line] }, noWriteOff),
      403,
      'FORBIDDEN',
    );

    const r = await ok(a.doc('/sale-returns', { saleId: sale.id, lines: [line] }, fx.owner));
    expect(r.total).toBe('12000.00');
    expect(r.relatedDocuments).toEqual([
      expect.objectContaining({ type: 'WRITE_OFF', status: 'POSTED' }),
    ]);
    const wo = (await a.get(`/documents/${r.relatedDocuments[0].id}`, fx.owner).expect(200)).body;
    expect(wo).toMatchObject({
      type: 'WRITE_OFF',
      writeOffReason: 'DAMAGED',
      relatedDocId: r.id,
      costTotal: '10000.00',
    });
    // Qaytgan juft brak bo'ldi: ochiq qadoqda hech narsa qolmadi.
    const wh = await stockOf(fx, fx.kids.id);
    expect(wh.openPacks).toEqual([]);
    expect(await balance(fx)).toEqual({ debt: '132000.00', advance: '0.00' });

    expectProblem(
      await a.doc(`/documents/${r.id}/cancel`, { note: 'x' }, fx.owner),
      409,
      'HAS_DEPENDENT_DOCUMENTS',
    );
    await ok(a.doc(`/documents/${wo.id}/cancel`, { note: 'Brak emas' }, fx.owner));
    await ok(a.doc(`/documents/${r.id}/cancel`, { note: 'Xato' }, fx.owner));
    expect(await balance(fx)).toEqual({ debt: '144000.00', advance: '0.00' });
    expect((await stockOf(fx, fx.kids.id)).openPacks).toEqual([]);
  });

  // ───────────────────────────── almashtirish ─────────────────────────────

  it('T-08 / FR-QAY-04: exchange for goods of equal price in one document; price mismatch is 409', async () => {
    const fx = await fixture(2);
    const sale = await sell(fx, [pairs(fx, '36', 2)], { payments: cash('24000.00') });
    const src = sale.lines[0].id;

    const mismatch = await a.doc(
      '/exchanges',
      {
        saleId: sale.id,
        returnLines: [{ sourceLineId: src, quantity: 2 }],
        newLines: [{ productId: fx.piece.id, mode: 'PIECE', size: '1.5', quantity: 1 }],
      },
      fx.owner,
    );
    expect(mismatch.status).toBe(409);
    expect(mismatch.body).toMatchObject({ code: 'PRICE_MISMATCH' });
    expect(mismatch.body.errors).toEqual([
      { currency: 'UZS', returnedValue: '24000.00', newValue: '200000.00' },
    ]);

    const ex = await ok(
      a.doc(
        '/exchanges',
        {
          saleId: sale.id,
          returnLines: [{ sourceLineId: src, quantity: 2 }],
          newLines: [pairs(fx, '37', 2)],
          note: "O'lcham to'g'ri kelmadi",
        },
        fx.owner,
      ),
    );
    expect(ex).toMatchObject({
      type: 'EXCHANGE',
      number: `AL-${year}-000001`,
      relatedDocId: sale.id,
      total: '0.00',
      costTotal: '0.00',
    });
    const incoming = ex.lines.filter((l: { isIncoming: boolean }) => l.isIncoming);
    const outgoing = ex.lines.filter((l: { isIncoming: boolean }) => !l.isIncoming);
    expect(incoming).toEqual([
      expect.objectContaining({ size: '36', quantity: 2, amount: '24000.00', sourceLineId: src }),
    ]);
    expect(outgoing).toEqual([
      expect.objectContaining({ size: '37', quantity: 2, amount: '24000.00' }),
    ]);
    expect(ex.payments).toEqual([]);
    expect(ex.ledger).toEqual([]);

    const wh = await stockOf(fx, fx.kids.id);
    expect(wh.openPacks[0].items).toEqual([
      { size: '36', quantity: 3 },
      { size: '37', quantity: 1 },
      { size: '38', quantity: 3 },
      { size: '39', quantity: 3 },
    ]);

    // Asl qator qaytib bo'ldi; berilgan tovarni esa qaytarish mumkin.
    expectProblem(
      await a.doc(
        '/sale-returns',
        {
          saleId: sale.id,
          lines: [{ sourceLineId: src, quantity: 1 }],
          payments: cash('12000.00'),
        },
        fx.owner,
      ),
      409,
      'RETURN_EXCEEDS_SALE',
    );
    const r = await ok(
      a.doc(
        '/sale-returns',
        {
          saleId: sale.id,
          lines: [{ sourceLineId: outgoing[0].id, quantity: 1 }],
          payments: cash('12000.00'),
        },
        fx.owner,
      ),
    );
    expect(r.total).toBe('12000.00');
    expectProblem(
      await a.doc(`/documents/${ex.id}/cancel`, { note: 'x' }, fx.owner),
      409,
      'HAS_DEPENDENT_DOCUMENTS',
    );
    await ok(a.doc(`/documents/${r.id}/cancel`, { note: 'x' }, fx.owner));
    await ok(a.doc(`/documents/${ex.id}/cancel`, { note: 'x' }, fx.owner));
    expect((await stockOf(fx, fx.kids.id)).openPacks[0].items).toEqual([
      { size: '36', quantity: 1 },
      { size: '37', quantity: 3 },
      { size: '38', quantity: 3 },
      { size: '39', quantity: 3 },
    ]);
  });

  // ───────────────────────────── yetkazib beruvchi ─────────────────────────────

  it('FR-XAR-07/08/11: supplier payment oldest purchase first, other currency, no overpayment; card and timeline', async () => {
    const fx = await fixture(5); // 600 000 qarz
    const second = await purchase(fx, fx.kids.id, 2); // 240 000
    expect(await supplierDebt(fx)).toEqual([{ currency: 'UZS', debt: '840000.00' }]);

    const base = { supplierId: fx.supplier.id, currency: 'UZS' };
    const p1 = await ok(
      a.doc('/supplier-payments', { ...base, payments: cash('700000.00') }, fx.owner),
    );
    expect(p1).toMatchObject({
      type: 'SUPPLIER_PAYMENT',
      number: `YT-${year}-000001`,
      total: '700000.00',
    });
    expect(p1.payments).toEqual([expect.objectContaining({ amount: '-700000.00' })]);
    const secondDebit = await ctx.prisma.counterpartyLedger.findFirstOrThrow({
      where: { documentId: second.id },
    });
    const alloc = await ctx.prisma.debtAllocation.findMany({
      where: { debitEntryId: secondDebit.id },
    });
    expect(alloc.map((x) => x.amount.toFixed(2))).toEqual(['100000.00']);
    expect(await supplierDebt(fx)).toEqual([{ currency: 'UZS', debt: '140000.00' }]);

    const over = await a.doc(
      '/supplier-payments',
      { ...base, payments: cash('140000.01') },
      fx.owner,
    );
    expectProblem(over, 409, 'OVERPAYMENT');

    // Dollarda: 10 USD × 12 800 = 128 000.
    const usd = await ok(
      a.doc('/supplier-payments', { ...base, payments: cash('10.00', 'USD') }, fx.owner),
    );
    expect(usd).toMatchObject({ currency: 'UZS', total: '128000.00', rate: '12800.0000' });
    expect(usd.ledger[0]).toMatchObject({ paidCurrency: 'USD', paidAmount: '10.00' });
    expect(await supplierDebt(fx)).toEqual([{ currency: 'UZS', debt: '12000.00' }]);

    const sc = (await a.get(`/suppliers/${fx.supplier.id}`, fx.owner).expect(200)).body;
    expect(sc.totals).toEqual([
      {
        currency: 'UZS',
        purchasesTotal: '840000.00',
        returnsTotal: '0.00',
        paymentsTotal: '828000.00',
      },
    ]);
    const tl = (await a.get(`/suppliers/${fx.supplier.id}/timeline`, fx.owner).expect(200)).body;
    expect(tl.items.map((x: { type: string }) => x.type)).toEqual([
      'SUPPLIER_PAYMENT',
      'SUPPLIER_PAYMENT',
      'PURCHASE',
      'PURCHASE',
    ]);
    const lg = (await a.get(`/suppliers/${fx.supplier.id}/ledger?limit=1`, fx.owner).expect(200))
      .body;
    expect(lg.items).toHaveLength(1);
    expect(lg.nextCursor).toEqual(expect.any(String));

    // To'lovni bekor qilish — qarz qaytadi.
    await ok(a.doc(`/documents/${usd.id}/cancel`, { note: 'Xato' }, fx.owner));
    expect(await supplierDebt(fx)).toEqual([{ currency: 'UZS', debt: '140000.00' }]);

    const viewer = await colleague(fx, ['supplier.view']);
    expectProblem(
      await a.doc('/supplier-payments', { ...base, payments: cash('1.00') }, viewer),
      403,
      'FORBIDDEN',
    );
  });

  it('FR-XAR-09/10: purchase return at batch price reduces stock and our debt; refund beyond debt; cancel rules', async () => {
    const fx = await fixture(0);
    const first = await purchase(fx, fx.kids.id, 2); // 240 000
    await ok(
      a.doc(
        '/supplier-payments',
        { supplierId: fx.supplier.id, currency: 'UZS', payments: cash('200000.00') },
        fx.owner,
      ),
    );
    expect(await supplierDebt(fx)).toEqual([{ currency: 'UZS', debt: '40000.00' }]);

    const body = {
      supplierId: fx.supplier.id,
      locationId: fx.warehouse.id,
      relatedDocId: first.id,
      lines: [{ productId: fx.kids.id, mode: 'FULL_PACK', quantity: 1 }],
    };
    expectProblem(await a.doc('/purchase-returns', body, fx.owner), 409, 'OVERPAYMENT');
    const r = await ok(
      a.doc('/purchase-returns', { ...body, payments: cash('80000.00') }, fx.owner),
    );
    expect(r).toMatchObject({
      type: 'PURCHASE_RETURN',
      number: `YQ-${year}-000001`,
      total: '120000.00',
      costTotal: '120000.00',
    });
    expect(r.payments).toEqual([expect.objectContaining({ amount: '80000.00' })]);
    expect(await supplierDebt(fx)).toEqual([{ currency: 'UZS', debt: '0.00' }]);
    expect((await stockOf(fx, fx.kids.id)).fullPacks).toBe(1);

    expectProblem(
      await a.doc(
        '/purchase-returns',
        { ...body, lines: [{ ...body.lines[0], quantity: 2 }] },
        fx.owner,
      ),
      409,
      'STOCK_INSUFFICIENT',
    );
    expectProblem(
      await a.doc(`/documents/${first.id}/cancel`, { note: 'x' }, fx.owner),
      409,
      'BATCH_HAS_SALES',
    );
    const card = (await a.get(`/suppliers/${fx.supplier.id}`, fx.owner).expect(200)).body;
    expect(card.totals[0]).toMatchObject({
      purchasesTotal: '120000.00',
      returnsTotal: '120000.00',
    });

    // Qaytarishni bekor qilish: qadoq qoldiqqa, qarz qaytadi.
    await ok(a.doc(`/documents/${r.id}/cancel`, { note: 'Xato' }, fx.owner));
    expect(await supplierDebt(fx)).toEqual([{ currency: 'UZS', debt: '40000.00' }]);
    expect((await stockOf(fx, fx.kids.id)).fullPacks).toBe(2);

    // Qaytarish harakatlari partiyada qoldi — kirimni bekor qilib bo'lmaydi (FR-XAR-10).
    expectProblem(
      await a.doc(`/documents/${first.id}/cancel`, { note: 'x' }, fx.owner),
      409,
      'BATCH_HAS_SALES',
    );
    // Qisman to'langan kirimni bekor qilish to'langanidan ortiq qarzni kamaytirardi → 409.
    const third = await purchase(fx, fx.kids.id, 1); // qarz 160 000
    await ok(
      a.doc(
        '/supplier-payments',
        { supplierId: fx.supplier.id, currency: 'UZS', payments: cash('60000.00') },
        fx.owner,
      ),
    );
    expectProblem(
      await a.doc(`/documents/${third.id}/cancel`, { note: 'x' }, fx.owner),
      409,
      'OVERPAYMENT',
    );
    expect(await supplierDebt(fx)).toEqual([{ currency: 'UZS', debt: '100000.00' }]);
    const storekeeper = await colleague(fx, ['purchase.create']);
    expectProblem(await a.doc('/purchase-returns', body, storekeeper), 403, 'FORBIDDEN');
  });

  // ───────────────────────────── parallel so'rovlar ─────────────────────────────

  it('NFR-06: concurrent payments against the same debt never over-allocate it', async () => {
    const fx = await fixture(1);
    const sale = await sell(fx, [packs(fx, 1)]);
    const results = await Promise.all(Array.from({ length: 6 }, () => pay(fx, '50000.00')));
    expect(results.map((r) => r.status)).toEqual(Array(6).fill(201));
    expect(await balance(fx)).toEqual({ debt: '0.00', advance: '156000.00' });
    const debit = await ctx.prisma.counterpartyLedger.findFirstOrThrow({
      where: { documentId: sale.id, kind: 'DEBT' },
    });
    const alloc = await ctx.prisma.debtAllocation.findMany({ where: { debitEntryId: debit.id } });
    expect(alloc.reduce((s, x) => s + Number(x.amount), 0)).toBe(144000);
    const advances = await ctx.prisma.counterpartyLedger.findMany({
      where: { customerId: fx.customer.id, kind: 'ADVANCE' },
    });
    expect(advances.reduce((s, x) => s + Number(x.amount), 0)).toBe(156000);
  });

  it('NFR-06: concurrent returns of the same sale line cannot exceed what was sold', async () => {
    const fx = await fixture(3);
    const sale = await sell(fx, [packs(fx, 2)]);
    const line = { sourceLineId: sale.lines[0].id, quantity: 1 };
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        a.doc('/sale-returns', { saleId: sale.id, lines: [line] }, fx.owner),
      ),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 201, 409, 409, 409]);
    for (const r of results.filter((x) => x.status === 409)) {
      expect(r.body.code).toBe('RETURN_EXCEEDS_SALE');
    }
    expect((await stockOf(fx, fx.kids.id)).fullPacks).toBe(3);
    expect(await balance(fx)).toEqual({ debt: '0.00', advance: '0.00' });
  });
});
