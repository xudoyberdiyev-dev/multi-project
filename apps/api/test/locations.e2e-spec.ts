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

describe('Locations (e2e)', () => {
  let ctx: TestContext;
  let owner: LoggedIn;

  beforeAll(async () => {
    ctx = await createApp();
    owner = await ownerSession(ctx);
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('CRUD + NAME_TAKEN + audit', async () => {
    const created = await ctx
      .http()
      .post(`${API}/locations`)
      .set(owner.auth)
      .send({ name: 'Asosiy ombor', type: 'WAREHOUSE' })
      .expect(201);
    expect(created.body).toEqual({
      id: expect.any(String),
      name: 'Asosiy ombor',
      type: 'WAREHOUSE',
      isActive: true,
    });

    const store = await ctx
      .http()
      .post(`${API}/locations`)
      .set(owner.auth)
      .send({ name: "Chilonzor do'koni", type: 'STORE', isActive: true })
      .expect(201);

    expectProblem(
      await ctx
        .http()
        .post(`${API}/locations`)
        .set(owner.auth)
        .send({ name: 'asosiy OMBOR', type: 'STORE' }),
      409,
      'NAME_TAKEN',
    );
    expectProblem(
      await ctx
        .http()
        .patch(`${API}/locations/${store.body.id}`)
        .set(owner.auth)
        .send({ name: 'Asosiy ombor' }),
      409,
      'NAME_TAKEN',
    );
    expectProblem(
      await ctx.http().post(`${API}/locations`).set(owner.auth).send({ name: 'X', type: 'SHOP' }),
      400,
      'VALIDATION',
    );

    const patched = await ctx
      .http()
      .patch(`${API}/locations/${store.body.id}`)
      .set(owner.auth)
      .send({ isActive: false, type: 'WAREHOUSE' })
      .expect(200);
    expect(patched.body).toMatchObject({
      name: "Chilonzor do'koni",
      type: 'WAREHOUSE',
      isActive: false,
    });

    // Ro'yxat — har qanday kirgan foydalanuvchiga (ruxsatsiz ham).
    const plain = await login(
      ctx,
      await createCompanyWithUser(ctx.prisma, { companyId: owner.companyId, permissions: [] }),
    );
    const list = await ctx.http().get(`${API}/locations`).set(plain.auth).expect(200);
    expect(list.body.map((l: { name: string }) => l.name)).toEqual([
      'Asosiy ombor',
      "Chilonzor do'koni",
    ]);
    expectProblem(
      await ctx.http().post(`${API}/locations`).set(plain.auth).send({ name: 'Y', type: 'STORE' }),
      403,
      'FORBIDDEN',
    );

    const actions = await ctx.prisma.auditLog.findMany({
      where: { entityType: 'Location' },
      select: { action: true },
    });
    expect(actions.map((a) => a.action).sort()).toEqual([
      'location.create',
      'location.create',
      'location.update',
    ]);
  });

  it("another company can't see or patch locations (404)", async () => {
    const other = await ownerSession(ctx);
    const loc = await ctx
      .http()
      .post(`${API}/locations`)
      .set(owner.auth)
      .send({ name: 'Yashirin ombor', type: 'WAREHOUSE' })
      .expect(201);
    expectProblem(
      await ctx
        .http()
        .patch(`${API}/locations/${loc.body.id}`)
        .set(other.auth)
        .send({ name: 'Hack' }),
      404,
      'NOT_FOUND',
    );
    const list = await ctx.http().get(`${API}/locations`).set(other.auth).expect(200);
    expect(list.body).toEqual([]);
  });
});
