import { RESET_CODE_STORE, ResetCodeStore } from '../src/auth/reset-code.store';
import { hashRefreshToken } from '../src/auth/tokens.service';
import {
  API,
  createApp,
  createCompanyWithUser,
  expectProblem,
  login,
  PASSWORD,
  TestContext,
} from './helpers';

describe('Auth (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  describe('health & errors', () => {
    it('GET /health is public', async () => {
      const res = await ctx.http().get(`${API}/health`).expect(200);
      expect(res.body).toEqual({ status: 'ok' });
    });

    it('unknown route → 404 problem+json', async () => {
      const res = await ctx.http().get(`${API}/nope`);
      expectProblem(res, 404, 'NOT_FOUND');
    });

    it('malformed JSON → 400 VALIDATION problem+json', async () => {
      const res = await ctx
        .http()
        .post(`${API}/auth/login`)
        .set('Content-Type', 'application/json')
        .send('{"phone":');
      expectProblem(res, 400, 'VALIDATION');
    });

    it('validation errors list fields', async () => {
      const res = await ctx.http().post(`${API}/auth/login`).send({ phone: '123', extra: 1 });
      expectProblem(res, 400, 'VALIDATION');
      const fields = (res.body.errors as { field: string }[]).map((e) => e.field);
      expect(fields).toEqual(expect.arrayContaining(['phone', 'password', 'extra']));
    });
  });

  describe('POST /auth/login', () => {
    it('returns a token pair and writes an audit row', async () => {
      const user = await createCompanyWithUser(ctx.prisma);
      const res = await ctx
        .http()
        .post(`${API}/auth/login`)
        .send({ phone: user.phone, password: PASSWORD, deviceName: 'iPhone' })
        .expect(200);
      expect(res.body).toEqual({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
        expiresIn: 900,
      });
      expect(Buffer.from(res.body.refreshToken, 'base64url').length).toBeGreaterThanOrEqual(32);

      const stored = await ctx.prisma.refreshToken.findMany({ where: { userId: user.userId } });
      expect(stored).toHaveLength(1);
      expect(stored[0].tokenHash).toBe(hashRefreshToken(res.body.refreshToken));
      expect(stored[0].tokenHash).not.toContain(res.body.refreshToken);
      expect(stored[0].deviceName).toBe('iPhone');
      const days = (stored[0].expiresAt.getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(29.9);
      expect(days).toBeLessThanOrEqual(30);

      const audit = await ctx.prisma.auditLog.findFirst({ where: { action: 'auth.login' } });
      expect(audit).toMatchObject({ companyId: user.companyId, userId: user.userId });
      expect(JSON.stringify(audit?.payload)).not.toContain(PASSWORD);
    });

    it('wrong password → 401', async () => {
      const user = await createCompanyWithUser(ctx.prisma);
      const res = await ctx
        .http()
        .post(`${API}/auth/login`)
        .send({ phone: user.phone, password: 'wrong-password' });
      expectProblem(res, 401, 'UNAUTHENTICATED');
    });

    it('unknown phone → 401', async () => {
      const res = await ctx
        .http()
        .post(`${API}/auth/login`)
        .send({ phone: '+998999999999', password: 'whatever1' });
      expectProblem(res, 401, 'UNAUTHENTICATED');
    });

    it('locks after 5 failures for 15 minutes (LOGIN_LOCKED), even with the right password', async () => {
      const user = await createCompanyWithUser(ctx.prisma);
      const attempt = (password: string) =>
        ctx.http().post(`${API}/auth/login`).send({ phone: user.phone, password });

      for (let i = 0; i < 4; i++)
        expectProblem(await attempt('bad-password'), 401, 'UNAUTHENTICATED');
      expectProblem(await attempt('bad-password'), 409, 'LOGIN_LOCKED');
      const locked = await attempt(PASSWORD);
      expectProblem(locked, 409, 'LOGIN_LOCKED');
      expect(locked.body.title).toBe("5 marta noto'g'ri parol, 15 daqiqa kuting");

      const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.userId } });
      const minutes = (row.lockedUntil!.getTime() - Date.now()) / 60_000;
      expect(minutes).toBeGreaterThan(14);
      expect(minutes).toBeLessThanOrEqual(15);

      // Blok muddati o'tgach kirish mumkin va hisoblagich nolga tushadi.
      await ctx.prisma.user.update({
        where: { id: user.userId },
        data: { lockedUntil: new Date(Date.now() - 1000) },
      });
      await attempt(PASSWORD).expect(200);
      const after = await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.userId } });
      expect(after).toMatchObject({ failedLogins: 0, lockedUntil: null });
    });

    it('successful login resets the failure counter', async () => {
      const user = await createCompanyWithUser(ctx.prisma);
      for (let i = 0; i < 3; i++) {
        await ctx
          .http()
          .post(`${API}/auth/login`)
          .send({ phone: user.phone, password: 'nope-nope' });
      }
      await login(ctx, user);
      const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.userId } });
      expect(row.failedLogins).toBe(0);
    });

    it('inactive user cannot log in → 401', async () => {
      const user = await createCompanyWithUser(ctx.prisma, { isActive: false });
      const res = await ctx
        .http()
        .post(`${API}/auth/login`)
        .send({ phone: user.phone, password: PASSWORD });
      expectProblem(res, 401, 'UNAUTHENTICATED');
    });
  });

  describe('POST /auth/refresh', () => {
    it('rotates the token; reusing the old one → 401 and revokes the family', async () => {
      const session = await login(ctx, await createCompanyWithUser(ctx.prisma));

      const first = await ctx
        .http()
        .post(`${API}/auth/refresh`)
        .send({ refreshToken: session.refreshToken })
        .expect(200);
      expect(first.body.refreshToken).not.toBe(session.refreshToken);
      expect(first.body.expiresIn).toBe(900);
      await ctx
        .http()
        .get(`${API}/me`)
        .set('Authorization', `Bearer ${first.body.accessToken}`)
        .expect(200);

      const old = await ctx.prisma.refreshToken.findUniqueOrThrow({
        where: { tokenHash: hashRefreshToken(session.refreshToken) },
      });
      expect(old.revokedAt).not.toBeNull();

      const reuse = await ctx
        .http()
        .post(`${API}/auth/refresh`)
        .send({ refreshToken: session.refreshToken });
      expectProblem(reuse, 401, 'UNAUTHENTICATED');

      // Qayta ishlatish aniqlangach, yangi token ham bekor qilinadi.
      const next = await ctx
        .http()
        .post(`${API}/auth/refresh`)
        .send({ refreshToken: first.body.refreshToken });
      expectProblem(next, 401, 'UNAUTHENTICATED');
    });

    it('unknown and expired tokens → 401', async () => {
      const session = await login(ctx, await createCompanyWithUser(ctx.prisma));
      expectProblem(
        await ctx.http().post(`${API}/auth/refresh`).send({ refreshToken: 'garbage' }),
        401,
        'UNAUTHENTICATED',
      );
      await ctx.prisma.refreshToken.updateMany({
        where: { userId: session.userId },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      expectProblem(
        await ctx.http().post(`${API}/auth/refresh`).send({ refreshToken: session.refreshToken }),
        401,
        'UNAUTHENTICATED',
      );
    });
  });

  describe('POST /auth/logout', () => {
    it('requires a token', async () => {
      const res = await ctx.http().post(`${API}/auth/logout`).send({ refreshToken: 'x' });
      expectProblem(res, 401, 'UNAUTHENTICATED');
    });

    it('revokes the refresh token', async () => {
      const session = await login(ctx, await createCompanyWithUser(ctx.prisma));
      await ctx
        .http()
        .post(`${API}/auth/logout`)
        .set(session.auth)
        .send({ refreshToken: session.refreshToken })
        .expect(204);
      expectProblem(
        await ctx.http().post(`${API}/auth/refresh`).send({ refreshToken: session.refreshToken }),
        401,
        'UNAUTHENTICATED',
      );
    });
  });

  describe('/me', () => {
    it('GET returns the profile and permissions; PATCH updates it', async () => {
      const session = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, { permissions: ['catalog.view', 'stock.view'] }),
      );
      const me = await ctx.http().get(`${API}/me`).set(session.auth).expect(200);
      expect(me.body).toEqual({
        id: session.userId,
        phone: session.phone,
        fullName: 'Test User',
        locale: 'UZ_LATN',
        companyId: session.companyId,
        permissions: ['catalog.view', 'stock.view'],
      });

      const patched = await ctx
        .http()
        .patch(`${API}/me`)
        .set(session.auth)
        .send({ fullName: '  Ali Valiyev ', locale: 'UZ_CYRL' })
        .expect(200);
      expect(patched.body).toMatchObject({ fullName: 'Ali Valiyev', locale: 'UZ_CYRL' });

      expectProblem(
        await ctx.http().patch(`${API}/me`).set(session.auth).send({ locale: 'EN' }),
        400,
        'VALIDATION',
      );
      expectProblem(
        await ctx.http().patch(`${API}/me`).set(session.auth).send({ phone: '+998901111111' }),
        400,
        'VALIDATION',
      );
    });

    it('rejects a tampered or missing token', async () => {
      expectProblem(await ctx.http().get(`${API}/me`), 401, 'UNAUTHENTICATED');
      expectProblem(
        await ctx.http().get(`${API}/me`).set('Authorization', 'Bearer abc.def.ghi'),
        401,
        'UNAUTHENTICATED',
      );
    });

    it('a deactivated user is rejected immediately', async () => {
      const session = await login(ctx, await createCompanyWithUser(ctx.prisma));
      await ctx.prisma.user.update({ where: { id: session.userId }, data: { isActive: false } });
      expectProblem(await ctx.http().get(`${API}/me`).set(session.auth), 401, 'UNAUTHENTICATED');
    });
  });

  describe('POST /me/password', () => {
    it('wrong old password → 409 PASSWORD_WRONG', async () => {
      const session = await login(ctx, await createCompanyWithUser(ctx.prisma));
      const res = await ctx
        .http()
        .post(`${API}/me/password`)
        .set(session.auth)
        .send({ oldPassword: 'not-my-password', newPassword: 'brand-new-pass' });
      expectProblem(res, 409, 'PASSWORD_WRONG');
    });

    it('new password shorter than 8 → 400', async () => {
      const session = await login(ctx, await createCompanyWithUser(ctx.prisma));
      const res = await ctx
        .http()
        .post(`${API}/me/password`)
        .set(session.auth)
        .send({ oldPassword: PASSWORD, newPassword: 'short' });
      expectProblem(res, 400, 'VALIDATION');
      expect(res.body.errors[0].field).toBe('newPassword');
    });

    it('changes the password and revokes all refresh tokens', async () => {
      const user = await createCompanyWithUser(ctx.prisma);
      const a = await login(ctx, user);
      const b = await login(ctx, user);
      await ctx
        .http()
        .post(`${API}/me/password`)
        .set(a.auth)
        .send({ oldPassword: PASSWORD, newPassword: 'brand-new-pass' })
        .expect(204);

      for (const token of [a.refreshToken, b.refreshToken]) {
        expectProblem(
          await ctx.http().post(`${API}/auth/refresh`).send({ refreshToken: token }),
          401,
          'UNAUTHENTICATED',
        );
      }
      expectProblem(
        await ctx.http().post(`${API}/auth/login`).send({ phone: user.phone, password: PASSWORD }),
        401,
        'UNAUTHENTICATED',
      );
      await login(ctx, { ...user, password: 'brand-new-pass' });
    });
  });

  describe('password reset', () => {
    const store = (): ResetCodeStore => ctx.app.get(RESET_CODE_STORE);

    it('request always returns 204 and does not reveal unknown phones', async () => {
      await ctx
        .http()
        .post(`${API}/auth/password-reset/request`)
        .send({ phone: '+998977777777' })
        .expect(204);
      expect(store().peekForTesting('+998977777777')).toBeUndefined();
    });

    it('happy path: code resets the password and revokes refresh tokens', async () => {
      const user = await createCompanyWithUser(ctx.prisma);
      const session = await login(ctx, user);

      await ctx
        .http()
        .post(`${API}/auth/password-reset/request`)
        .send({ phone: user.phone })
        .expect(204);
      const code = store().peekForTesting(user.phone);
      expect(code).toMatch(/^\d{6}$/);

      await ctx
        .http()
        .post(`${API}/auth/password-reset/confirm`)
        .send({ phone: user.phone, code, newPassword: 'reset-pass-123' })
        .expect(204);

      expectProblem(
        await ctx.http().post(`${API}/auth/refresh`).send({ refreshToken: session.refreshToken }),
        401,
        'UNAUTHENTICATED',
      );
      await login(ctx, { ...user, password: 'reset-pass-123' });

      // Kod bir martalik.
      expectProblem(
        await ctx
          .http()
          .post(`${API}/auth/password-reset/confirm`)
          .send({ phone: user.phone, code, newPassword: 'another-pass-1' }),
        409,
        'CODE_INVALID',
      );
    });

    it('wrong code → 409 CODE_INVALID; burned after 5 attempts', async () => {
      const user = await createCompanyWithUser(ctx.prisma);
      await ctx
        .http()
        .post(`${API}/auth/password-reset/request`)
        .send({ phone: user.phone })
        .expect(204);
      const code = store().peekForTesting(user.phone)!;
      const wrong = code === '000000' ? '111111' : '000000';

      for (let i = 0; i < 5; i++) {
        expectProblem(
          await ctx
            .http()
            .post(`${API}/auth/password-reset/confirm`)
            .send({ phone: user.phone, code: wrong, newPassword: 'reset-pass-123' }),
          409,
          'CODE_INVALID',
        );
      }
      expectProblem(
        await ctx
          .http()
          .post(`${API}/auth/password-reset/confirm`)
          .send({ phone: user.phone, code, newPassword: 'reset-pass-123' }),
        409,
        'CODE_INVALID',
      );
    });

    it('confirm validates the new password length', async () => {
      const res = await ctx
        .http()
        .post(`${API}/auth/password-reset/confirm`)
        .send({ phone: '+998901234567', code: '123456', newPassword: '1234567' });
      expectProblem(res, 400, 'VALIDATION');
    });
  });
});
