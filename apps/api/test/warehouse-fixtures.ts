import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { dateOnly } from '../src/common/time/tashkent';
import { API, LoggedIn, TestContext } from './helpers';

/** Global CBU kursini yozadi (ExchangeRate kompaniyaga bog'liq emas). */
export async function seedRate(prisma: PrismaClient, date: string, rate: string): Promise<void> {
  await prisma.exchangeRate.upsert({
    where: { date_currency: { date: dateOnly(date), currency: 'USD' } },
    create: { date: dateOnly(date), currency: 'USD', rate },
    update: { rate },
  });
}

export interface Fixture {
  owner: LoggedIn;
  warehouse: { id: string };
  store: { id: string };
  store2: { id: string };
  supplier: { id: string };
  /** 40×5, 41×5, 42×5 = 15 juft. */
  packed: { id: string; packConfigId: string };
  /** Dona tovar: o'lchamlar "1.5" va "2". */
  piece: { id: string };
}

let seq = 0;
const uniq = (p: string) => `${p} ${++seq}-${Math.random().toString(36).slice(2, 6)}`;

export function api(ctx: TestContext) {
  return {
    get: (path: string, who: LoggedIn) => ctx.http().get(`${API}${path}`).set(who.auth),
    post: (path: string, body: object, who: LoggedIn) =>
      ctx.http().post(`${API}${path}`).set(who.auth).send(body),
    patch: (path: string, body: object, who: LoggedIn) =>
      ctx.http().patch(`${API}${path}`).set(who.auth).send(body),
    put: (path: string, body: object, who: LoggedIn) =>
      ctx.http().put(`${API}${path}`).set(who.auth).send(body),
    /** Hujjat POST: har chaqiruvda yangi Idempotency-Key (berilmasa). */
    doc: (path: string, body: object, who: LoggedIn, key: string | null = randomUUID()) => {
      const req = ctx.http().post(`${API}${path}`).set(who.auth);
      if (key !== null) req.set('Idempotency-Key', key);
      return req.send(body);
    },
  };
}

export async function setupFixture(ctx: TestContext, owner: LoggedIn): Promise<Fixture> {
  const a = api(ctx);
  const ok = async (res: Promise<{ status: number; body: any }>, status = 201) => {
    const r = await res;
    if (r.status !== status) throw new Error(`fixture: ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  };
  const warehouse = await ok(
    a.post('/locations', { name: uniq('Ombor'), type: 'WAREHOUSE' }, owner),
  );
  const store = await ok(a.post('/locations', { name: uniq("Do'kon"), type: 'STORE' }, owner));
  const store2 = await ok(a.post('/locations', { name: uniq("Do'kon"), type: 'STORE' }, owner));
  const supplier = await ok(a.post('/suppliers', { name: uniq('Yetkazuvchi') }, owner));
  const cat = await ok(a.post('/categories', { name: uniq('Kategoriya') }, owner));
  const pc = await ok(
    a.post(
      '/pack-configs',
      {
        name: uniq('Qadoq'),
        items: [
          { size: '40', quantity: 5 },
          { size: '41', quantity: 5 },
          { size: '42', quantity: 5 },
        ],
      },
      owner,
    ),
  );
  const packed = await ok(
    a.post(
      '/products',
      {
        categoryId: cat.id,
        packConfigId: pc.id,
        article: uniq('KR'),
        name: uniq('Krossovka'),
        unitKind: 'PACKED',
        minStock: 20,
      },
      owner,
    ),
  );
  const piece = await ok(
    a.post(
      '/products',
      { categoryId: cat.id, article: uniq('KO'), name: uniq("Ko'rpa"), unitKind: 'PIECE' },
      owner,
    ),
  );
  await ok(
    a.put(
      `/products/${piece.id}/prices`,
      {
        priceCurrency: 'UZS',
        sizes: [
          { size: '1.5', wholesaleUnitPrice: '200000.00', retailUnitPrice: '250000.00' },
          { size: '2', wholesaleUnitPrice: '300000.00', retailUnitPrice: '350000.00' },
        ],
      },
      owner,
    ),
    200,
  );
  return {
    owner,
    warehouse,
    store,
    store2,
    supplier,
    packed: { id: packed.id, packConfigId: pc.id },
    piece,
  };
}
