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

describe('Catalog (e2e)', () => {
  let ctx: TestContext;
  let owner: LoggedIn;

  beforeAll(async () => {
    ctx = await createApp();
    owner = await ownerSession(ctx);
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  const post = (path: string, body: object, who: LoggedIn = owner) =>
    ctx.http().post(`${API}${path}`).set(who.auth).send(body);
  const patch = (path: string, body: object, who: LoggedIn = owner) =>
    ctx.http().patch(`${API}${path}`).set(who.auth).send(body);
  const put = (path: string, body: object, who: LoggedIn = owner) =>
    ctx.http().put(`${API}${path}`).set(who.auth).send(body);
  const get = (path: string, who: LoggedIn = owner) =>
    ctx.http().get(`${API}${path}`).set(who.auth);

  let seq = 0;
  const uniq = (prefix: string) => `${prefix} ${++seq}`;

  async function createCategory(name = uniq('Kategoriya')) {
    const res = await post('/categories', { name }).expect(201);
    return res.body as { id: string; name: string };
  }
  async function createPackConfig(
    items = [
      { size: '40', quantity: 6 },
      { size: '41', quantity: 6 },
    ],
  ) {
    const res = await post('/pack-configs', { name: uniq('Qadoq'), items }).expect(201);
    return res.body as { id: string; totalUnits: number };
  }
  async function createPackedProduct(extra: object = {}) {
    const cat = await createCategory();
    const pc = await createPackConfig();
    const res = await post('/products', {
      categoryId: cat.id,
      packConfigId: pc.id,
      article: uniq('ART'),
      name: uniq('Krossovka'),
      unitKind: 'PACKED',
      ...extra,
    }).expect(201);
    return res.body as Record<string, unknown> & { id: string };
  }

  describe('RBAC', () => {
    it('401 without a token', async () => {
      expectProblem(await ctx.http().get(`${API}/categories`), 401, 'UNAUTHENTICATED');
      expectProblem(
        await ctx.http().post(`${API}/categories`).send({ name: 'X' }),
        401,
        'UNAUTHENTICATED',
      );
    });

    it('403 for a user without catalog.manage; view still allowed', async () => {
      const viewer = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, {
          companyId: owner.companyId,
          permissions: ['catalog.view'],
        }),
      );
      await get('/categories', viewer).expect(200);
      expectProblem(await post('/categories', { name: 'Taqiqlangan' }, viewer), 403, 'FORBIDDEN');
      expectProblem(await post('/brands', { name: 'Taqiqlangan' }, viewer), 403, 'FORBIDDEN');
      expectProblem(
        await post('/locations', { name: 'X', type: 'STORE' }, viewer),
        403,
        'FORBIDDEN',
      );
    });

    it('403 for catalog.view without price.manage on prices', async () => {
      const product = await createPackedProduct();
      const manager = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, {
          companyId: owner.companyId,
          permissions: ['catalog.view', 'catalog.manage'],
        }),
      );
      expectProblem(
        await put(
          `/products/${product.id}/prices`,
          { priceCurrency: 'UZS', wholesalePackPrice: '1.00', retailUnitPrice: '1.00' },
          manager,
        ),
        403,
        'FORBIDDEN',
      );
    });
  });

  describe('tenant isolation', () => {
    it("company B cannot read or patch company A's rows (404)", async () => {
      const other = await ownerSession(ctx);
      const cat = await createCategory();
      const brand = (await post('/brands', { name: uniq('Brend') }).expect(201)).body;
      const product = await createPackedProduct();

      expectProblem(
        await patch(`/categories/${cat.id}`, { name: 'Hack' }, other),
        404,
        'NOT_FOUND',
      );
      expectProblem(await get(`/categories/${cat.id}/attributes`, other), 404, 'NOT_FOUND');
      expectProblem(await patch(`/brands/${brand.id}`, { name: 'Hack' }, other), 404, 'NOT_FOUND');
      expectProblem(await get(`/products/${product.id}`, other), 404, 'NOT_FOUND');
      expectProblem(
        await patch(`/products/${product.id}`, { name: 'Hack' }, other),
        404,
        'NOT_FOUND',
      );

      const list = await get('/categories', other).expect(200);
      expect(list.body).toEqual([]);
      const products = await get('/products', other).expect(200);
      expect(products.body.items).toEqual([]);

      // Boshqa kompaniyaning kategoriyasiga model biriktirib bo'lmaydi.
      const res = await post(
        '/products',
        { categoryId: cat.id, article: 'X1', name: 'X', unitKind: 'PIECE' },
        other,
      );
      expectProblem(res, 400, 'VALIDATION');
      expect(res.body.errors[0].field).toBe('categoryId');

      // Bir xil nom boshqa kompaniyada band emas.
      await post('/categories', { name: cat.name }, other).expect(201);
    });

    it('non-UUID ids → 404', async () => {
      expectProblem(await patch('/categories/not-a-uuid', { name: 'x' }), 404, 'NOT_FOUND');
    });
  });

  describe('categories & attributes', () => {
    it('creates, lists and patches; NAME_TAKEN (case-insensitive)', async () => {
      const res = await post('/categories', { name: '  Oyoq kiyim  ' }).expect(201);
      expect(res.body).toEqual({ id: expect.any(String), name: 'Oyoq kiyim', isActive: true });

      const dup = await post('/categories', { name: 'oyoq KIYIM' });
      expectProblem(dup, 409, 'NAME_TAKEN');
      expect(dup.body.title).toBe('Bu nom band');

      const second = await createCategory();
      expectProblem(
        await patch(`/categories/${second.id}`, { name: 'Oyoq kiyim' }),
        409,
        'NAME_TAKEN',
      );

      const patched = await patch(`/categories/${res.body.id}`, { isActive: false }).expect(200);
      expect(patched.body).toMatchObject({ name: 'Oyoq kiyim', isActive: false });
      // O'z nomini qayta saqlash mumkin.
      await patch(`/categories/${res.body.id}`, { name: 'Oyoq kiyim' }).expect(200);

      const list = await get('/categories').expect(200);
      expect(list.body.map((c: { name: string }) => c.name)).toContain('Oyoq kiyim');

      expectProblem(await post('/categories', { name: '' }), 400, 'VALIDATION');
      expectProblem(await patch(`/categories/${second.id}`, { name: null }), 400, 'VALIDATION');

      const audit = await ctx.prisma.auditLog.findMany({
        where: { entityId: res.body.id },
        orderBy: { createdAt: 'asc' },
      });
      expect(audit.map((a) => a.action)).toEqual([
        'category.create',
        'category.update',
        'category.update',
      ]);
      expect(audit[0].payload).toEqual({ name: 'Oyoq kiyim' });
    });

    it('attributes: create, list, patch, NAME_TAKEN within category', async () => {
      const cat = await createCategory();
      const a = await post(`/categories/${cat.id}/attributes`, {
        name: 'Material',
        sortOrder: 2,
      }).expect(201);
      expect(a.body).toEqual({
        id: expect.any(String),
        categoryId: cat.id,
        name: 'Material',
        sortOrder: 2,
      });
      await post(`/categories/${cat.id}/attributes`, { name: 'Mavsum' }).expect(201);

      expectProblem(
        await post(`/categories/${cat.id}/attributes`, { name: 'material' }),
        409,
        'NAME_TAKEN',
      );
      const other = await createCategory();
      await post(`/categories/${other.id}/attributes`, { name: 'Material' }).expect(201);

      const list = await get(`/categories/${cat.id}/attributes`).expect(200);
      expect(list.body.map((x: { name: string }) => x.name)).toEqual(['Mavsum', 'Material']);

      const p = await patch(`/attributes/${a.body.id}`, { name: 'Tarkib', sortOrder: 0 }).expect(
        200,
      );
      expect(p.body).toMatchObject({ name: 'Tarkib', sortOrder: 0 });
      expectProblem(await patch(`/attributes/${a.body.id}`, { name: 'Mavsum' }), 409, 'NAME_TAKEN');
      expectProblem(
        await post('/categories/00000000-0000-4000-8000-000000000000/attributes', { name: 'X' }),
        404,
        'NOT_FOUND',
      );
    });
  });

  describe('brands', () => {
    it('create, list, patch, NAME_TAKEN', async () => {
      const b = await post('/brands', { name: 'Nike' }).expect(201);
      expect(b.body).toEqual({ id: expect.any(String), name: 'Nike' });
      expectProblem(await post('/brands', { name: 'NIKE' }), 409, 'NAME_TAKEN');
      const a = await post('/brands', { name: 'Adidas' }).expect(201);
      expectProblem(await patch(`/brands/${a.body.id}`, { name: 'Nike' }), 409, 'NAME_TAKEN');
      await patch(`/brands/${a.body.id}`, { name: 'Adidas Originals' }).expect(200);
      const list = await get('/brands').expect(200);
      expect(list.body.map((x: { name: string }) => x.name)).toEqual(
        expect.arrayContaining(['Nike', 'Adidas Originals']),
      );
    });
  });

  describe('pack configs', () => {
    it('computes totalUnits and sorts items; validates items', async () => {
      const res = await post('/pack-configs', {
        name: '36-41 (12)',
        items: [
          { size: '41', quantity: 2 },
          { size: '36', quantity: 1 },
          { size: '37', quantity: 2 },
          { size: '38', quantity: 3 },
          { size: '39', quantity: 2 },
          { size: '40', quantity: 2 },
        ],
      }).expect(201);
      expect(res.body).toMatchObject({ name: '36-41 (12)', totalUnits: 12, inUse: false });
      expect(res.body.items.map((i: { size: string }) => i.size)).toEqual([
        '36',
        '37',
        '38',
        '39',
        '40',
        '41',
      ]);

      expectProblem(
        await post('/pack-configs', { name: '36-41 (12)', items: [{ size: '1', quantity: 1 }] }),
        409,
        'NAME_TAKEN',
      );
      for (const items of [
        [],
        [{ size: '', quantity: 1 }],
        [{ size: '40', quantity: 0 }],
        [{ size: '40', quantity: 1.5 }],
        [
          { size: '40', quantity: 1 },
          { size: ' 40 ', quantity: 2 },
        ],
      ]) {
        expectProblem(await post('/pack-configs', { name: uniq('Bad'), items }), 400, 'VALIDATION');
      }
    });

    it('PATCH replaces items while unused; CONFIG_IN_USE once a product references it', async () => {
      const pc = await createPackConfig();
      const p1 = await patch(`/pack-configs/${pc.id}`, {
        items: [
          { size: '42', quantity: 5 },
          { size: '43', quantity: 5 },
          { size: '44', quantity: 5 },
        ],
      }).expect(200);
      expect(p1.body).toMatchObject({ totalUnits: 15, inUse: false });
      expect(p1.body.items).toHaveLength(3);

      const cat = await createCategory();
      await post('/products', {
        categoryId: cat.id,
        packConfigId: pc.id,
        article: uniq('A'),
        name: 'Model',
        unitKind: 'PACKED',
      }).expect(201);

      const list = await get('/pack-configs').expect(200);
      expect(list.body.find((x: { id: string }) => x.id === pc.id).inUse).toBe(true);

      const res = await patch(`/pack-configs/${pc.id}`, { items: [{ size: '42', quantity: 1 }] });
      expectProblem(res, 409, 'CONFIG_IN_USE');
      expectProblem(
        await patch(`/pack-configs/${pc.id}`, { name: 'Yangi nom' }),
        409,
        'CONFIG_IN_USE',
      );
    });
  });

  describe('products', () => {
    it('creates a PACKED product with attributes, sizes=[], stockUnits=0, priceCurrency=UZS', async () => {
      const cat = await createCategory();
      const attr = (
        await post(`/categories/${cat.id}/attributes`, { name: 'Material' }).expect(201)
      ).body;
      const brand = (await post('/brands', { name: uniq('Brand') }).expect(201)).body;
      const pc = await createPackConfig();
      const res = await post('/products', {
        categoryId: cat.id,
        brandId: brand.id,
        packConfigId: pc.id,
        article: ' 1520 ',
        name: 'Krossovka 1520',
        color: 'qora',
        unitKind: 'PACKED',
        minStock: 24,
        attributes: [{ attributeDefinitionId: attr.id, value: 'Teri' }],
      }).expect(201);
      expect(res.body).toEqual({
        id: expect.any(String),
        categoryId: cat.id,
        brandId: brand.id,
        packConfigId: pc.id,
        imageFileId: null,
        article: '1520',
        name: 'Krossovka 1520',
        color: 'qora',
        unitKind: 'PACKED',
        minStock: 24,
        isActive: true,
        priceCurrency: 'UZS',
        wholesalePackPrice: null,
        wholesaleUnitPrice: null,
        retailUnitPrice: null,
        sizes: [],
        attributes: [{ attributeDefinitionId: attr.id, value: 'Teri' }],
        barcodes: [], // Sprint 6
        stockUnits: 0,
      });
      await get(`/products/${res.body.id}`).expect(200);
      const audit = await ctx.prisma.auditLog.findFirst({
        where: { action: 'product.create', entityId: res.body.id },
      });
      expect(audit?.payload).toMatchObject({ article: '1520', unitKind: 'PACKED' });
    });

    it('PACKED without packConfig → PACK_CONFIG_REQUIRED; PIECE needs none', async () => {
      const cat = await createCategory();
      const res = await post('/products', {
        categoryId: cat.id,
        article: uniq('A'),
        name: 'Model',
        unitKind: 'PACKED',
      });
      expectProblem(res, 409, 'PACK_CONFIG_REQUIRED');
      expect(res.body.title).toBe('Qadoqli tovarga konfiguratsiya biriktiring');

      const piece = await post('/products', {
        categoryId: cat.id,
        article: uniq('K'),
        name: "Ko'rpa",
        unitKind: 'PIECE',
      }).expect(201);
      expect(piece.body).toMatchObject({ packConfigId: null, color: '', wholesaleUnitPrice: null });

      const pc = await createPackConfig();
      expectProblem(
        await post('/products', {
          categoryId: cat.id,
          packConfigId: pc.id,
          article: uniq('K'),
          name: "Ko'rpa",
          unitKind: 'PIECE',
        }),
        400,
        'VALIDATION',
      );
    });

    it('PATCH removing the packConfig of a PACKED product → PACK_CONFIG_REQUIRED', async () => {
      const product = await createPackedProduct();
      expectProblem(
        await patch(`/products/${product.id}`, { packConfigId: null }),
        409,
        'PACK_CONFIG_REQUIRED',
      );
      const piece = await patch(`/products/${product.id}`, { unitKind: 'PIECE' }).expect(200);
      expect(piece.body).toMatchObject({ unitKind: 'PIECE', packConfigId: null });
    });

    it('ARTICLE_TAKEN for same article+color; same article with another color is OK', async () => {
      const cat = await createCategory();
      const pc = await createPackConfig();
      const base = { categoryId: cat.id, packConfigId: pc.id, name: 'M', unitKind: 'PACKED' };
      await post('/products', { ...base, article: 'Z-100', color: 'qora' }).expect(201);
      const dup = await post('/products', { ...base, article: 'Z-100', color: 'qora' });
      expectProblem(dup, 409, 'ARTICLE_TAKEN');
      expect(dup.body.title).toBe('Bu artikul va rang band');
      const white = await post('/products', { ...base, article: 'Z-100', color: 'oq' }).expect(201);
      await post('/products', { ...base, article: 'Z-100' }).expect(201);

      expectProblem(
        await patch(`/products/${white.body.id}`, { color: 'qora' }),
        409,
        'ARTICLE_TAKEN',
      );
      await patch(`/products/${white.body.id}`, { color: 'jigarrang', name: 'M2' }).expect(200);
    });

    it("attributes must belong to the product's category", async () => {
      const cat = await createCategory();
      const other = await createCategory();
      const foreign = (
        await post(`/categories/${other.id}/attributes`, { name: 'Mavsum' }).expect(201)
      ).body;
      const res = await post('/products', {
        categoryId: cat.id,
        article: uniq('A'),
        name: 'M',
        unitKind: 'PIECE',
        attributes: [{ attributeDefinitionId: foreign.id, value: 'Qish' }],
      });
      expectProblem(res, 400, 'VALIDATION');
      expect(res.body.errors[0].field).toBe('attributes.0.attributeDefinitionId');
    });

    it('PATCH changing category drops old attribute values', async () => {
      const cat = await createCategory();
      const attr = (
        await post(`/categories/${cat.id}/attributes`, { name: 'Material' }).expect(201)
      ).body;
      const created = await post('/products', {
        categoryId: cat.id,
        article: uniq('A'),
        name: 'M',
        unitKind: 'PIECE',
        attributes: [{ attributeDefinitionId: attr.id, value: 'Paxta' }],
      }).expect(201);
      const other = await createCategory();
      const moved = await patch(`/products/${created.body.id}`, { categoryId: other.id }).expect(
        200,
      );
      expect(moved.body).toMatchObject({ categoryId: other.id, attributes: [] });
    });
  });

  describe('prices', () => {
    it('PACKED: requires pack + retail price; computes wholesaleUnitPrice with 4 decimals', async () => {
      const cat = await createCategory();
      const pc = await createPackConfig([
        { size: '36', quantity: 3 },
        { size: '37', quantity: 4 },
        { size: '38', quantity: 4 },
        { size: '39', quantity: 4 },
      ]);
      expect(pc.totalUnits).toBe(15);
      const product = (
        await post('/products', {
          categoryId: cat.id,
          packConfigId: pc.id,
          article: uniq('P'),
          name: 'Tufli',
          unitKind: 'PACKED',
        }).expect(201)
      ).body;

      const missing = await put(`/products/${product.id}/prices`, {
        priceCurrency: 'UZS',
        wholesalePackPrice: '100000.00',
      });
      expectProblem(missing, 409, 'PRICE_REQUIRED');

      const res = await put(`/products/${product.id}/prices`, {
        priceCurrency: 'UZS',
        wholesalePackPrice: '100000',
        retailUnitPrice: '8500.5',
      }).expect(200);
      expect(res.body).toMatchObject({
        priceCurrency: 'UZS',
        wholesalePackPrice: '100000.00',
        wholesaleUnitPrice: '6666.6667',
        retailUnitPrice: '8500.50',
        sizes: [],
      });

      const usd = await put(`/products/${product.id}/prices`, {
        priceCurrency: 'USD',
        wholesalePackPrice: '9999999999999999.99',
        retailUnitPrice: '0.01',
      }).expect(200);
      expect(usd.body).toMatchObject({
        priceCurrency: 'USD',
        wholesalePackPrice: '9999999999999999.99',
        wholesaleUnitPrice: '666666666666666.6660',
      });

      const audit = await ctx.prisma.auditLog.count({
        where: { action: 'product.prices_update', entityId: product.id },
      });
      expect(audit).toBe(2);
    });

    it('PIECE: requires at least one sizes row; replaces sizes', async () => {
      const cat = await createCategory();
      const product = (
        await post('/products', {
          categoryId: cat.id,
          article: uniq('K'),
          name: "Ko'rpa",
          unitKind: 'PIECE',
        }).expect(201)
      ).body;

      expectProblem(
        await put(`/products/${product.id}/prices`, { priceCurrency: 'UZS' }),
        409,
        'PRICE_REQUIRED',
      );
      expectProblem(
        await put(`/products/${product.id}/prices`, { priceCurrency: 'UZS', sizes: [] }),
        409,
        'PRICE_REQUIRED',
      );

      const res = await put(`/products/${product.id}/prices`, {
        priceCurrency: 'UZS',
        sizes: [
          { size: '2 kishilik', wholesaleUnitPrice: '250000', retailUnitPrice: '300000.00' },
          {
            size: '1,5 kishilik',
            wholesaleUnitPrice: '200000',
            retailUnitPrice: '240000',
            isActive: false,
          },
        ],
      }).expect(200);
      expect(res.body.wholesaleUnitPrice).toBeNull();
      expect(res.body.sizes).toEqual([
        {
          size: '1,5 kishilik',
          wholesaleUnitPrice: '200000.00',
          retailUnitPrice: '240000.00',
          isActive: false,
        },
        {
          size: '2 kishilik',
          wholesaleUnitPrice: '250000.00',
          retailUnitPrice: '300000.00',
          isActive: true,
        },
      ]);

      const single = await put(`/products/${product.id}/prices`, {
        priceCurrency: 'UZS',
        sizes: [{ size: '', wholesaleUnitPrice: '1', retailUnitPrice: '2' }],
      }).expect(200);
      expect(single.body.sizes).toEqual([
        { size: '', wholesaleUnitPrice: '1.00', retailUnitPrice: '2.00', isActive: true },
      ]);

      expectProblem(
        await put(`/products/${product.id}/prices`, {
          priceCurrency: 'UZS',
          wholesalePackPrice: '1.00',
          sizes: [{ size: '', wholesaleUnitPrice: '1', retailUnitPrice: '2' }],
        }),
        400,
        'VALIDATION',
      );
      expectProblem(
        await put(`/products/${product.id}/prices`, {
          priceCurrency: 'UZS',
          sizes: [
            { size: 'A', wholesaleUnitPrice: '1', retailUnitPrice: '2' },
            { size: 'A', wholesaleUnitPrice: '1', retailUnitPrice: '2' },
          ],
        }),
        400,
        'VALIDATION',
      );
    });

    it('money must be a string: JSON numbers, 3 decimals and negatives are rejected', async () => {
      const product = await createPackedProduct();
      const url = `/products/${product.id}/prices`;
      const cases: object[] = [
        { priceCurrency: 'UZS', wholesalePackPrice: 100000, retailUnitPrice: '1.00' },
        { priceCurrency: 'UZS', wholesalePackPrice: '1.00', retailUnitPrice: 1.5 },
        { priceCurrency: 'UZS', wholesalePackPrice: '1.005', retailUnitPrice: '1.00' },
        { priceCurrency: 'UZS', wholesalePackPrice: '1e5', retailUnitPrice: '1.00' },
        { priceCurrency: 'UZS', wholesalePackPrice: '-1.00', retailUnitPrice: '1.00' },
        { priceCurrency: 'UZS', wholesalePackPrice: '12345678901234567', retailUnitPrice: '1.00' },
        { priceCurrency: 'EUR', wholesalePackPrice: '1.00', retailUnitPrice: '1.00' },
      ];
      for (const body of cases) {
        const res = await put(url, body);
        expectProblem(res, 400, 'VALIDATION');
      }
      const res = await put(url, cases[0]);
      expect(res.body.errors).toEqual([
        { field: 'wholesalePackPrice', message: expect.stringContaining('money string') },
      ]);
    });

    it('PUT prices on unknown product → 404', async () => {
      expectProblem(
        await put('/products/00000000-0000-4000-8000-000000000000/prices', {
          priceCurrency: 'UZS',
        }),
        404,
        'NOT_FOUND',
      );
    });
  });

  describe('GET /products (pagination & search)', () => {
    let catId: string;
    let catB: string;

    beforeAll(async () => {
      catId = (await createCategory('Sahifalash')).id;
      catB = (await createCategory('Boshqa kategoriya')).id;
      const puma = (await post('/brands', { name: 'Puma Sport' }).expect(201)).body;
      for (let i = 1; i <= 7; i++) {
        await post('/products', {
          categoryId: catId,
          article: `PG-${i}`,
          name: `Pagination ${String(i).padStart(2, '0')}`,
          unitKind: 'PIECE',
          ...(i === 3 ? { brandId: puma.id } : {}),
        }).expect(201);
      }
      // Bir xil nomli ikki model — tartib id bo'yicha barqaror bo'lishi kerak.
      await post('/products', {
        categoryId: catB,
        article: 'SAME-1',
        name: 'Pagination 04',
        unitKind: 'PIECE',
      }).expect(201);
    });

    it('walks all pages with a stable order and no duplicates', async () => {
      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const res: { body: { items: { id: string; name: string }[]; nextCursor: string | null } } =
          await get(
            `/products?q=pagination&limit=3${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
          ).expect(200);
        expect(res.body.items.length).toBeLessThanOrEqual(3);
        seen.push(...res.body.items.map((p) => p.id));
        cursor = res.body.nextCursor;
        pages++;
      } while (cursor && pages < 10);
      expect(pages).toBe(3);
      expect(seen).toHaveLength(8);
      expect(new Set(seen).size).toBe(8);

      const all = await get('/products?q=pagination&limit=100').expect(200);
      expect(all.body.items.map((p: { id: string }) => p.id)).toEqual(seen);
      expect(all.body.nextCursor).toBeNull();
      const names = all.body.items.map((p: { name: string }) => p.name);
      expect(names).toEqual([...names].sort());
    });

    it('filters by categoryId and searches by article and brand name (case-insensitive)', async () => {
      const byCat = await get(`/products?categoryId=${catB}`).expect(200);
      expect(byCat.body.items.map((p: { article: string }) => p.article)).toEqual(['SAME-1']);

      const byBrand = await get('/products?q=PUMA').expect(200);
      expect(byBrand.body.items.map((p: { article: string }) => p.article)).toEqual(['PG-3']);

      const byArticle = await get('/products?q=pg-5').expect(200);
      expect(byArticle.body.items.map((p: { article: string }) => p.article)).toEqual(['PG-5']);
    });

    it('validates limit and cursor', async () => {
      for (const qs of ['limit=0', 'limit=101', 'limit=abc', 'cursor=bogus', 'categoryId=nope']) {
        expectProblem(await get(`/products?${qs}`), 400, 'VALIDATION');
      }
      const def = await get('/products').expect(200);
      expect(Array.isArray(def.body.items)).toBe(true);
    });
  });
});
