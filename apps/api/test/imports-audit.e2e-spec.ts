import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { tashkentDate } from '../src/common/time/tashkent';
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

/** Sprint 5: boshlang'ich qoldiq importi (FR-TIZ-09) va audit jurnali (FR-TIZ-06). */
describe('Imports and audit log (e2e)', () => {
  let ctx: TestContext;
  let a: ReturnType<typeof api>;

  beforeAll(async () => {
    ctx = await createApp();
    a = api(ctx);
    await seedRate(ctx.prisma, tashkentDate(), '12800');
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  const uploadFile = (who: LoggedIn, body: Buffer, name: string) =>
    ctx.http().post(`${API}/imports`).set(who.auth).attach('file', body, { filename: name });
  const post = (path: string, who: LoggedIn, key: string | null = randomUUID()) => {
    const req = ctx.http().post(`${API}${path}`).set(who.auth);
    if (key) req.set('Idempotency-Key', key);
    return req.send({});
  };

  interface Names {
    warehouse: string;
    store: string;
    packed: string;
    piece: string;
    supplier: string;
  }

  async function names(fx: Fixture): Promise<Names> {
    const loc = (id: string) =>
      ctx.prisma.location.findUniqueOrThrow({ where: { id } }).then((l) => l.name);
    const art = (id: string) =>
      ctx.prisma.product.findUniqueOrThrow({ where: { id } }).then((p) => p.article);
    return {
      warehouse: await loc(fx.warehouse.id),
      store: await loc(fx.store.id),
      packed: await art(fx.packed.id),
      piece: await art(fx.piece.id),
      supplier: (await ctx.prisma.supplier.findUniqueOrThrow({ where: { id: fx.supplier.id } }))
        .name,
    };
  }

  async function workbook(sheets: Record<string, (string | number)[][]>): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    for (const [name, rows] of Object.entries(sheets)) {
      const ws = wb.addWorksheet(name);
      for (const r of rows) ws.addRow(r);
    }
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  const STOCK_HEAD = ['Joy', 'Artikul', 'Rang', 'Shakl', "O'lcham", 'Miqdor', 'Tannarx', 'Valyuta'];

  async function validFile(n: Names): Promise<Buffer> {
    return workbook({
      Qoldiq: [
        STOCK_HEAD,
        [n.warehouse, n.packed, '', 'QADOQ', '', 2, 120000, 'UZS'],
        [n.warehouse, n.packed, '', 'OCHIQ', '40', 3, '8 000', ''],
        [n.store, n.piece, '', 'DONA', '1.5', 4, 150000, 'UZS'],
      ],
      Mijozlar: [
        ['Ism', 'Telefon', 'Turi', 'Valyuta', 'Qarz', 'Avans', 'Muddat'],
        ['Import mijoz', '97 700 00 01', 'Ulgurji', 'UZS', 500000, '', '31.12.2030'],
        ['Avansli mijoz', '', '', 'USD', '', 20, ''],
      ],
      'Yetkazib beruvchilar': [
        ['Nomi', 'Telefon', 'Valyuta', 'Qarz'],
        [n.supplier, '', 'UZS', 300000],
      ],
    });
  }

  const stockUnits = async (fx: Fixture) =>
    (await a.get('/reports/stock', fx.owner).expect(200)).body.totals.units;

  it('template download (xlsx and csv)', async () => {
    const owner = await ownerSession(ctx);
    const x = await ctx
      .http()
      .get(`${API}/imports/template`)
      .set(owner.auth)
      .buffer(true)
      .expect(200);
    expect(x.headers['content-type']).toContain('spreadsheetml');
    expect(x.headers['content-disposition']).toContain('multishop-import.xlsx');
    const c = await ctx
      .http()
      .get(`${API}/imports/template?format=csv&section=customers`)
      .set(owner.auth)
      .expect(200);
    expect(c.text).toContain('Ism');
    expectProblem(await a.get('/imports/template?format=pdf', owner), 400, 'VALIDATION');
  });

  it('validation errors are row-level; a failed job cannot be applied', async () => {
    const fx = await setupFixture(ctx, await ownerSession(ctx));
    const n = await names(fx);
    const file = await workbook({
      Qoldiq: [
        STOCK_HEAD,
        ['Yoq joy', n.packed, '', 'QADOQ', '', 1, 1000, ''],
        [n.warehouse, 'YOQ-ARTIKUL', '', 'QADOQ', '', 1, 1000, ''],
        [n.warehouse, n.packed, '', 'BOSHQA', '', 1, 1000, ''],
        [n.warehouse, n.packed, '', 'OCHIQ', '99', 1, 1000, ''],
        [n.warehouse, n.packed, '', 'QADOQ', '', -1, 'abc', 'EUR'],
      ],
      Mijozlar: [
        ['Ism', 'Telefon', 'Qarz', 'Avans', 'Muddat'],
        ['Ikkalasi', '12', 100, 50, '31.02.2030'],
      ],
    });
    const res = await uploadFile(fx.owner, file, 'xato.xlsx').expect(201);
    expect(res.body.status).toBe('FAILED');
    const fields = res.body.errors.map(
      (e: { row: number; field: string }) => `${e.row}:${e.field}`,
    );
    expect(fields).toEqual(
      expect.arrayContaining([
        '2:location',
        '3:article',
        '4:form',
        '5:size',
        '6:quantity',
        '6:cost',
        '6:currency',
      ]),
    );
    expect(res.body.errors.every((e: { message: string }) => e.message.length > 0)).toBe(true);
    expect(res.body.errors.some((e: { sheet: string }) => e.sheet === 'Mijozlar')).toBe(true);
    expectProblem(await post(`/imports/${res.body.id}/apply`, fx.owner), 409, 'IMPORT_HAS_ERRORS');

    expectProblem(
      await uploadFile(fx.owner, Buffer.from('foo,bar\n1,2\n'), 'x.csv'),
      409,
      'FILE_INVALID',
    );
    expectProblem(await ctx.http().post(`${API}/imports`).set(fx.owner.auth), 400, 'VALIDATION');
  });

  it('upload → preview → apply (one document, idempotent) → rollback by reversal', async () => {
    const fx = await setupFixture(ctx, await ownerSession(ctx));
    const n = await names(fx);
    const up = await uploadFile(fx.owner, await validFile(n), 'qoldiq.xlsx').expect(201);
    expect(up.body).toMatchObject({
      status: 'VALIDATED',
      errors: [],
      openingDocumentId: null,
      summary: {
        rows: 6,
        stockRows: 3,
        customerRows: 2,
        supplierRows: 1,
        totalUnits: 30 + 3 + 4,
        fullPacks: 2,
        newCustomers: 2,
        newSuppliers: 0,
        stockValue: { UZS: '864000.00', USD: '0.00' },
        customerDebt: { UZS: '500000.00', USD: '0.00' },
        customerAdvance: { UZS: '0.00', USD: '20.00' },
        supplierDebt: { UZS: '300000.00', USD: '0.00' },
      },
    });
    expect(up.body.preview).toHaveLength(6);
    const keys = Object.keys(up.body.preview[0]);
    for (const row of up.body.preview) expect(Object.keys(row)).toEqual(keys);
    expect((await a.get(`/imports/${up.body.id}`, fx.owner).expect(200)).body.status).toBe(
      'VALIDATED',
    );
    expect((await a.get('/imports', fx.owner).expect(200)).body.items).toHaveLength(1);

    const key = randomUUID();
    const applied = await post(`/imports/${up.body.id}/apply`, fx.owner, key);
    expect(applied.status).toBe(201);
    expect(applied.body).toMatchObject({
      status: 'APPLIED',
      openingDocumentId: expect.any(String),
    });
    const replay = await post(`/imports/${up.body.id}/apply`, fx.owner, key);
    expect(replay.status).toBe(201);
    expect(replay.body.openingDocumentId).toBe(applied.body.openingDocumentId);
    expectProblem(
      await post(`/imports/${up.body.id}/apply`, fx.owner),
      409,
      'IMPORT_ALREADY_APPLIED',
    );
    expectProblem(await post(`/imports/${up.body.id}/apply`, fx.owner, null), 400, 'VALIDATION');

    const doc = await a.get(`/documents/${applied.body.openingDocumentId}`, fx.owner).expect(200);
    expect(doc.body).toMatchObject({ type: 'OPENING_BALANCE', status: 'POSTED' });
    expect(await ctx.prisma.document.count({ where: { companyId: fx.owner.companyId } })).toBe(1);

    expect(await stockUnits(fx)).toBe(37);
    const stock = (await a.get('/reports/stock', fx.owner).expect(200)).body;
    expect(stock.totals.costValue).toBe('864000.00');
    const debtors = (await a.get('/reports/debtors', fx.owner).expect(200)).body;
    expect(debtors.rows).toEqual([
      expect.objectContaining({
        name: 'Import mijoz',
        phone: '+998977000001',
        type: 'Ulgurji',
        debt: '500000.00',
        oldestDueDate: '2030-12-31',
      }),
    ]);
    const adv = await ctx.prisma.customerBalance.findFirstOrThrow({
      where: { companyId: fx.owner.companyId, currency: 'USD' },
    });
    expect(adv.advance.toFixed(2)).toBe('20.00');
    const sup = (await a.get(`/suppliers/${fx.supplier.id}`, fx.owner).expect(200)).body;
    expect(sup.balances).toEqual([{ currency: 'UZS', debt: '300000.00' }]);
    // Movements: imported stock counts as incoming.
    const mv = (await a.get('/reports/movements', fx.owner).expect(200)).body;
    expect(mv.totals).toMatchObject({ purchased: 37, closing: 37 });

    const rb = await post(`/imports/${up.body.id}/rollback`, fx.owner);
    expect(rb.status).toBe(201);
    expect(rb.body.status).toBe('ROLLED_BACK');
    expect(await stockUnits(fx)).toBe(0);
    const balances = await ctx.prisma.customerBalance.findMany({
      where: { companyId: fx.owner.companyId },
    });
    for (const b of balances) {
      expect(b.debt.toFixed(2)).toBe('0.00');
      expect(b.advance.toFixed(2)).toBe('0.00');
    }
    const sup2 = (await a.get(`/suppliers/${fx.supplier.id}`, fx.owner).expect(200)).body;
    expect(sup2.balances.every((b: { debt: string }) => b.debt === '0.00')).toBe(true);
    expect(
      await ctx.prisma.document.findFirst({
        where: { reversalOfId: applied.body.openingDocumentId },
      }),
    ).not.toBeNull();
    expectProblem(
      await post(`/imports/${up.body.id}/rollback`, fx.owner),
      409,
      'IMPORT_NOT_APPLIED',
    );
    // Bekor qilingan importni qayta qo'llab bo'lmaydi (yangi fayl yuklanadi).
    expectProblem(
      await post(`/imports/${up.body.id}/apply`, fx.owner),
      409,
      'IMPORT_ALREADY_APPLIED',
    );
  });

  it('CSV upload of a single section; permissions', async () => {
    const fx = await setupFixture(ctx, await ownerSession(ctx));
    const csv = '﻿Nomi;Telefon;Valyuta;Qarz\r\nYangi yetkazuvchi;;USD;1 500,50\r\n';
    const up = await uploadFile(fx.owner, Buffer.from(csv), 'sup.csv').expect(201);
    expect(up.body).toMatchObject({
      status: 'VALIDATED',
      summary: { newSuppliers: 1, supplierDebt: { USD: '1500.50' } },
    });
    await post(`/imports/${up.body.id}/apply`, fx.owner).expect(201);
    const s = await ctx.prisma.supplier.findFirstOrThrow({
      where: { companyId: fx.owner.companyId, name: 'Yangi yetkazuvchi' },
      include: { balances: true },
    });
    expect(s.balances.map((b) => [b.currency, b.debt.toFixed(2)])).toEqual([['USD', '1500.50']]);

    const viewer = await login(
      ctx,
      await createCompanyWithUser(ctx.prisma, {
        companyId: fx.owner.companyId,
        permissions: ['report.view'],
      }),
    );
    expectProblem(await a.get('/imports', viewer), 403, 'FORBIDDEN');
    expectProblem(await uploadFile(viewer, Buffer.from(csv), 'sup.csv'), 403, 'FORBIDDEN');
  });

  // ───────────────────────────── audit ─────────────────────────────

  it('audit log (FR-TIZ-06): logins, documents, settings; filters and paging', async () => {
    const seeded = await createCompanyWithUser(ctx.prisma);
    await ctx
      .http()
      .post(`${API}/auth/login`)
      .send({ phone: seeded.phone, password: 'wrong-password' })
      .expect(401);
    const owner = await login(ctx, seeded);
    const fx = await setupFixture(ctx, owner);
    const exp = await a
      .doc(
        '/expenses',
        {
          expenseKind: 'TRANSPORT',
          currency: 'UZS',
          total: '1000.00',
          payments: [{ method: 'CASH', currency: 'UZS', amount: '1000.00' }],
        },
        owner,
      )
      .expect(201);
    await a.doc(`/documents/${exp.body.id}/cancel`, { note: 'Xato' }, owner).expect(201);
    await a.patch('/company', { name: 'Yangi nom' }, owner).expect(200);

    const all = (await a.get('/audit-logs?limit=100', owner).expect(200)).body;
    const actions = all.items.map((x: { action: string }) => x.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'auth.login_failed',
        'auth.login',
        'document.post',
        'document.cancel',
        'company.update',
        'location.create',
        'product.create',
      ]),
    );
    // Yangidan eskiga.
    const times = all.items.map((x: { createdAt: string }) => x.createdAt);
    expect([...times].sort().reverse()).toEqual(times);
    expect(all.items.find((x: { action: string }) => x.action === 'company.update')).toMatchObject({
      userId: owner.userId,
      userName: 'Test User',
      entityType: 'Company',
    });

    const docs = (await a.get('/audit-logs?action=document.', owner).expect(200)).body;
    expect(docs.items.map((x: { action: string }) => x.action).sort()).toEqual([
      'document.cancel',
      'document.post',
    ]);
    const cancel = (
      await a.get(`/audit-logs?action=document.cancel&entityId=${exp.body.id}`, owner).expect(200)
    ).body;
    expect(cancel.items).toHaveLength(1);
    const byUser = (await a.get(`/audit-logs?userId=${owner.userId}&limit=100`, owner).expect(200))
      .body;
    expect(byUser.items.every((x: { userId: string }) => x.userId === owner.userId)).toBe(true);
    const future = (await a.get('/audit-logs?from=2099-01-01', owner).expect(200)).body;
    expect(future.items).toEqual([]);

    // Kursor bilan sahifalash: takrorsiz, hammasi.
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const q: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
      const page: { items: { id: string }[]; nextCursor: string | null } = (
        await a.get(`/audit-logs?limit=3${q}`, owner).expect(200)
      ).body;
      seen.push(...page.items.map((x) => x.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual(all.items.map((x: { id: string }) => x.id));

    // Boshqa kompaniya va ruxsatsiz foydalanuvchi.
    const other = await ownerSession(ctx);
    const otherItems = (await a.get('/audit-logs?limit=100', other).expect(200)).body.items;
    expect(otherItems.every((x: { userId: string | null }) => x.userId !== owner.userId)).toBe(
      true,
    );
    const seller = await login(
      ctx,
      await createCompanyWithUser(ctx.prisma, {
        companyId: fx.owner.companyId,
        permissions: ['sale.create'],
      }),
    );
    expectProblem(await a.get('/audit-logs', seller), 403, 'FORBIDDEN');
    expectProblem(await a.get('/audit-logs?userId=nope', owner), 400, 'VALIDATION');
  });
});
