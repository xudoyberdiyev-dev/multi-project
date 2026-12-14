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

/** 1×1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/**
 * Sprint 5: fayllar (FR-TIZ-04, FR-KAT-06), kompaniya sozlamalari va chek/nakladnoy PDF
 * (FR-SAV-12, S-26).
 */
describe('Files, company settings and receipts (e2e)', () => {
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

  const upload = (path: string, who: LoggedIn, body: Buffer, name = 'rasm.png') =>
    ctx
      .http()
      .put(`${API}${path}`)
      .set(who.auth)
      .attach('file', body, { filename: name, contentType: 'image/png' });

  const binary = (res: any, cb: (err: Error | null, body: Buffer) => void) => {
    const chunks: Buffer[] = [];
    res.on('data', (c: Buffer) => chunks.push(c));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  };

  describe('product image and company logo', () => {
    let fx: Fixture;
    beforeAll(async () => {
      fx = await setupFixture(ctx, await ownerSession(ctx));
    });

    it('uploads a product image, reads it back, replaces it', async () => {
      const res = await upload(`/products/${fx.packed.id}/image`, fx.owner, PNG).expect(200);
      expect(res.body.imageFileId).toEqual(expect.any(String));
      const first = res.body.imageFileId;
      const file = await ctx
        .http()
        .get(`${API}/files/${first}`)
        .set(fx.owner.auth)
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(file.headers['content-type']).toBe('image/png');
      expect(Buffer.compare(file.body, PNG)).toBe(0);

      const again = await upload(`/products/${fx.packed.id}/image`, fx.owner, PNG).expect(200);
      expect(again.body.imageFileId).not.toBe(first);
      expect(await ctx.prisma.fileObject.findUnique({ where: { id: first } })).toBeNull();
      const audit = await ctx.prisma.auditLog.count({
        where: { companyId: fx.owner.companyId, action: 'product.image_update' },
      });
      expect(audit).toBe(2);

      // Boshqa kompaniya o'qiy olmaydi.
      const other = await ownerSession(ctx);
      expectProblem(await a.get(`/files/${again.body.imageFileId}`, other), 404, 'NOT_FOUND');
    });

    it('validates uploads: missing, not an image, too large; permissions', async () => {
      expectProblem(
        await ctx.http().put(`${API}/products/${fx.packed.id}/image`).set(fx.owner.auth),
        400,
        'VALIDATION',
      );
      expectProblem(
        await upload(`/products/${fx.packed.id}/image`, fx.owner, Buffer.from('<svg/>'), 'x.svg'),
        400,
        'VALIDATION',
      );
      const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
      expectProblem(
        await upload(`/products/${fx.packed.id}/image`, fx.owner, big),
        409,
        'FILE_TOO_LARGE',
      );
      const viewer = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, {
          companyId: fx.owner.companyId,
          permissions: ['catalog.view'],
        }),
      );
      expectProblem(await upload(`/products/${fx.packed.id}/image`, viewer, PNG), 403, 'FORBIDDEN');
    });

    it('company settings: get, patch, logo with a signed URL', async () => {
      const c0 = await a.get('/company', fx.owner).expect(200);
      expect(c0.body).toMatchObject({ id: fx.owner.companyId, logoFileId: null, logoUrl: null });
      const patched = await a
        .patch(
          '/company',
          { name: 'Мульти шоп', phone: '+998 90 123 45 67', address: 'Toshkent, Chorsu' },
          fx.owner,
        )
        .expect(200);
      expect(patched.body).toMatchObject({
        name: 'Мульти шоп',
        phone: '+998 90 123 45 67',
        address: 'Toshkent, Chorsu',
      });
      expectProblem(await a.patch('/company', { name: '' }, fx.owner), 400, 'VALIDATION');

      const logo = await upload('/company/logo', fx.owner, PNG).expect(200);
      expect(logo.body.logoFileId).toEqual(expect.any(String));
      expect(logo.body.logoUrl).toMatch(
        new RegExp(`/api/v1/files/${logo.body.logoFileId}/content\\?exp=\\d+&sig=`),
      );
      const url = logo.body.logoUrl.slice(logo.body.logoUrl.indexOf('/api/v1'));
      const pub = await ctx.http().get(url).buffer(true).parse(binary).expect(200);
      expect(Buffer.compare(pub.body, PNG)).toBe(0);
      await ctx
        .http()
        .get(url.replace(/sig=[^&]+/, 'sig=AAAA'))
        .expect(404);

      const seller = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, {
          companyId: fx.owner.companyId,
          permissions: ['sale.create'],
        }),
      );
      await a.get('/company', seller).expect(200);
      expectProblem(await a.patch('/company', { name: 'X' }, seller), 403, 'FORBIDDEN');
      const actions = (
        await ctx.prisma.auditLog.findMany({
          where: { companyId: fx.owner.companyId, action: { startsWith: 'company.' } },
        })
      ).map((x) => x.action);
      expect(actions.sort()).toEqual(['company.logo_update', 'company.update']);
    });
  });

  describe('receipt PDF', () => {
    let fx: Fixture;
    let sale: any;
    beforeAll(async () => {
      fx = await setupFixture(ctx, await ownerSession(ctx));
      await upload('/company/logo', fx.owner, PNG).expect(200);
      await a
        .patch('/company', { name: 'Мульти шоп', address: 'Чорсу бозори' }, fx.owner)
        .expect(200);
      const customer = (
        await a
          .post(
            '/customers',
            { name: 'Жасур Каримов', type: 'RETAIL', phone: '+998901112233' },
            fx.owner,
          )
          .expect(201)
      ).body;
      await a
        .doc(
          '/purchases',
          {
            supplierId: fx.supplier.id,
            locationId: fx.store.id,
            currency: 'UZS',
            lines: [
              {
                productId: fx.piece.id,
                mode: 'PIECE',
                size: '1.5',
                quantity: 3,
                unitPrice: '150000.00',
              },
            ],
          },
          fx.owner,
        )
        .expect(201);
      sale = (
        await a
          .doc(
            '/sales',
            {
              saleKind: 'RETAIL',
              customerId: customer.id,
              locationId: fx.store.id,
              currency: 'UZS',
              lines: [{ productId: fx.piece.id, mode: 'PIECE', size: '1.5', quantity: 2 }],
              payments: [{ method: 'CASH', currency: 'UZS', amount: '300000.00' }],
            },
            fx.owner,
          )
          .expect(201)
      ).body;
    });

    it.each(['58', '80', 'a4'])('returns a %s PDF for a sale', async (format) => {
      const res = await ctx
        .http()
        .get(`${API}/documents/${sale.id}/receipt?format=${format}`)
        .set(fx.owner.auth)
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toContain(`${sale.number}.pdf`);
      expect(res.body.subarray(0, 5).toString()).toBe('%PDF-');
      expect(res.body.length).toBeGreaterThan(2000);
    });

    it('Cyrillic locale, payments and returns; rejects other documents and bad format', async () => {
      await ctx
        .http()
        .get(`${API}/documents/${sale.id}/receipt?locale=UZ_CYRL`)
        .set(fx.owner.auth)
        .expect(200);
      const ret = await a
        .doc(
          '/sale-returns',
          {
            saleId: sale.id,
            lines: [{ sourceLineId: sale.lines[0].id, quantity: 1 }],
            payments: [{ method: 'CASH', currency: 'UZS', amount: '250000.00' }],
          },
          fx.owner,
        )
        .expect(201);
      await ctx
        .http()
        .get(`${API}/documents/${ret.body.id}/receipt?format=a4`)
        .set(fx.owner.auth)
        .expect(200);
      const purchase = await ctx.prisma.document.findFirstOrThrow({
        where: { companyId: fx.owner.companyId, type: 'PURCHASE' },
      });
      expectProblem(await a.get(`/documents/${purchase.id}/receipt`, fx.owner), 400, 'VALIDATION');
      expectProblem(
        await a.get(`/documents/${sale.id}/receipt?format=a5`, fx.owner),
        400,
        'VALIDATION',
      );
      const other = await ownerSession(ctx);
      expectProblem(await a.get(`/documents/${sale.id}/receipt`, other), 404, 'NOT_FOUND');
    });
  });
});
