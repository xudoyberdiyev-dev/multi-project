import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { ALL_PERMISSION_CODES, OWNER_ROLE_NAME, PermissionCode } from '../src/auth/permissions';
import { CBU_RATE_CLIENT, CbuRateClient } from '../src/exchange-rates/cbu-rate.client';
import { PrismaService } from '../src/prisma/prisma.service';

export const API = '/api/v1';
export const PASSWORD = 'secret-pass-1';

export interface TestContext {
  app: INestApplication<App>;
  prisma: PrismaService;
  http: () => ReturnType<typeof request>;
}

/** Testlarda tarmoq yo'q: standart CBU mijozi har doim xato beradi. */
export const offlineCbuClient: CbuRateClient = {
  fetchUsdRate: () => Promise.reject(new Error('network disabled in tests')),
};

export async function createApp(opts: { cbuClient?: CbuRateClient } = {}): Promise<TestContext> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CBU_RATE_CLIENT)
    .useValue(opts.cbuClient ?? offlineCbuClient)
    .compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>({ logger: false });
  configureApp(app);
  await app.init();
  return {
    app,
    prisma: app.get(PrismaService),
    http: () => request(app.getHttpServer()),
  };
}

let phoneSeq = 0;
/** Har chaqiruvda noyob test telefon raqami. */
export function nextPhone(): string {
  phoneSeq += 1;
  return `+99890${String(phoneSeq).padStart(7, '0')}`;
}

export interface SeededUser {
  companyId: string;
  userId: string;
  phone: string;
  password: string;
}

/** Kompaniya + rol (berilgan ruxsatlar) + foydalanuvchi. */
export async function createCompanyWithUser(
  prisma: PrismaClient,
  opts: {
    permissions?: readonly PermissionCode[];
    isActive?: boolean;
    companyId?: string;
    roleName?: string;
  } = {},
): Promise<SeededUser> {
  const companyId =
    opts.companyId ?? (await prisma.company.create({ data: { name: 'Test do`kon' } })).id;
  const permissions = opts.permissions ?? ALL_PERMISSION_CODES;
  const role = await prisma.role.create({
    data: {
      companyId,
      name: opts.roleName ?? `${OWNER_ROLE_NAME}-${Math.random().toString(36).slice(2, 8)}`,
      isSystem: !opts.permissions,
      permissions: {
        create: permissions.map((code) => ({ companyId, permissionCode: code })),
      },
    },
  });
  const phone = nextPhone();
  const user = await prisma.user.create({
    data: {
      companyId,
      phone,
      fullName: 'Test User',
      passwordHash: await bcrypt.hash(PASSWORD, 4),
      isActive: opts.isActive ?? true,
      roles: { create: { companyId, roleId: role.id } },
    },
  });
  return { companyId, userId: user.id, phone, password: PASSWORD };
}

export interface LoggedIn extends SeededUser {
  accessToken: string;
  refreshToken: string;
  auth: { Authorization: string };
}

export async function login(ctx: TestContext, user: SeededUser): Promise<LoggedIn> {
  const res = await ctx
    .http()
    .post(`${API}/auth/login`)
    .send({ phone: user.phone, password: user.password });
  if (res.status !== 200) {
    throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return {
    ...user,
    accessToken: res.body.accessToken,
    refreshToken: res.body.refreshToken,
    auth: { Authorization: `Bearer ${res.body.accessToken}` },
  };
}

/** Kompaniya egasi (hamma ruxsat) va tokenlari. */
export async function ownerSession(ctx: TestContext): Promise<LoggedIn> {
  return login(ctx, await createCompanyWithUser(ctx.prisma));
}

export function expectProblem(
  res: { status: number; headers: Record<string, string>; body: Record<string, unknown> },
  status: number,
  code: string,
): void {
  expect({ status: res.status, code: res.body.code }).toEqual({ status, code });
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  expect(res.body.status).toBe(status);
  expect(typeof res.body.type).toBe('string');
  expect(typeof res.body.title).toBe('string');
}
