import { NotificationsService } from '../src/notifications/notifications.service';
import { tashkentDate } from '../src/common/time/tashkent';
import { SMS_SENDER, SmsSender } from '../src/sms/sms-sender';
import { SmsService } from '../src/sms/sms.service';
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
 * Sprint 5: ilova ichidagi eslatmalar (FR-HIS-15) va qarz SMS'i (FR-HIS-16, FR-MIJ-10).
 * SMS yuboruvchi — test log yuboruvchisi, `send` jest bilan almashtiriladi (tarmoq yo'q).
 */
describe('Notifications and SMS (e2e)', () => {
  let ctx: TestContext;
  let a: ReturnType<typeof api>;
  let sender: SmsSender;
  const today = tashkentDate();
  const addDays = (iso: string, n: number) =>
    new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    ctx = await createApp();
    a = api(ctx);
    sender = ctx.app.get(SMS_SENDER);
    await seedRate(ctx.prisma, today, '12800');
  });

  afterEach(() => jest.restoreAllMocks());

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

  let seq = 0;
  async function customerWithDebt(
    fx: { owner: LoggedIn },
    opts: {
      phone?: string | null;
      smsMode?: 'AUTO' | 'MANUAL';
      amount?: string;
      due?: string;
    } = {},
  ) {
    seq += 1;
    const c = await ok(
      a.post(
        '/customers',
        {
          name: `Akmal ${seq}`,
          type: 'WHOLESALE',
          phone: opts.phone === undefined ? `+9989377${String(seq).padStart(5, '0')}` : opts.phone,
          smsMode: opts.smsMode ?? 'MANUAL',
        },
        fx.owner,
      ),
    );
    if (opts.amount) {
      const adj = await ok(
        a.doc(
          '/debt-adjustments',
          { customerId: c.id, currency: 'UZS', amount: opts.amount, note: 'Eski qarz' },
          fx.owner,
        ),
      );
      if (opts.due) {
        await ctx.prisma.counterpartyLedger.updateMany({
          where: { documentId: adj.id, kind: 'DEBT' },
          data: { dueDate: new Date(`${opts.due}T00:00:00.000Z`) },
        });
      }
    }
    return c;
  }

  // ───────────────────────────── eslatmalar ─────────────────────────────

  describe('notifications (FR-HIS-15)', () => {
    let fx: Fixture;
    beforeAll(async () => {
      fx = await setupFixture(ctx, await ownerSession(ctx));
      // 1 qadoq = 15 juft < minStock 20 → kam qoldiq.
      await ok(
        a.doc(
          '/purchases',
          {
            supplierId: fx.supplier.id,
            locationId: fx.warehouse.id,
            currency: 'UZS',
            lines: [
              { productId: fx.packed.id, mode: 'FULL_PACK', quantity: 1, unitPrice: '120000.00' },
            ],
          },
          fx.owner,
        ),
      );
      await customerWithDebt(fx, { amount: '144000.00', due: '2020-01-10' });
    });

    it('daily job creates one notification per type and day (deduplicated)', async () => {
      const svc = ctx.app.get(NotificationsService);
      expect(await svc.generateFor(fx.owner.companyId, today)).toBe(2);
      expect(await svc.generateFor(fx.owner.companyId, today)).toBe(0);
      await Promise.all([
        svc.generateFor(fx.owner.companyId, today),
        svc.generateFor(fx.owner.companyId, today),
      ]);
      const rows = await ctx.prisma.notification.findMany({
        where: { companyId: fx.owner.companyId },
      });
      expect(rows.map((r) => r.type).sort()).toEqual(['LOW_STOCK', 'OVERDUE_DEBT']);

      const list = await ok(a.get('/notifications', fx.owner), 200);
      expect(list.nextCursor).toBeNull();
      const overdue = list.items.find((n: { type: string }) => n.type === 'OVERDUE_DEBT');
      expect(overdue).toMatchObject({
        readAt: null,
        payload: {
          date: today,
          count: 1,
          totals: [
            { currency: 'UZS', amount: '144000.00' },
            { currency: 'USD', amount: '0.00' },
          ],
        },
      });
      const low = list.items.find((n: { type: string }) => n.type === 'LOW_STOCK');
      expect(low.payload).toMatchObject({ date: today, count: 1 });

      // Ertasi kun — yana yangi (eskirgan kurs ham, chunki ertaga kurs yo'q).
      const next = await svc.generateFor(fx.owner.companyId, addDays(today, 1));
      expect(next).toBeGreaterThanOrEqual(2);
    });

    it('lists with paging, counts unread, marks read', async () => {
      const page1 = await ok(a.get('/notifications?limit=1', fx.owner), 200);
      expect(page1.items).toHaveLength(1);
      expect(page1.nextCursor).toEqual(expect.any(String));
      const page2 = await ok(
        a.get(`/notifications?limit=1&cursor=${page1.nextCursor}`, fx.owner),
        200,
      );
      expect(page2.items[0].id).not.toBe(page1.items[0].id);

      const before = (await ok(a.get('/notifications/unread-count', fx.owner), 200)).count;
      await a.post(`/notifications/${page1.items[0].id}/read`, {}, fx.owner).expect(204);
      await a.post(`/notifications/${page1.items[0].id}/read`, {}, fx.owner).expect(204);
      expect((await ok(a.get('/notifications/unread-count', fx.owner), 200)).count).toBe(
        before - 1,
      );
      const unread = await ok(a.get('/notifications?unreadOnly=true', fx.owner), 200);
      expect(unread.items.map((n: { id: string }) => n.id)).not.toContain(page1.items[0].id);
      expect(await ok(a.post('/notifications/read-all', {}, fx.owner), 200)).toEqual({
        updated: before - 1,
      });
      expectProblem(
        await a.post('/notifications/0190f0a0-0000-7000-8000-000000000000/read', {}, fx.owner),
        404,
        'NOT_FOUND',
      );
      // Boshqa kompaniya ko'rmaydi.
      const other = await ownerSession(ctx);
      expect((await ok(a.get('/notifications', other), 200)).items).toEqual([]);
    });
  });

  // ───────────────────────────── SMS ─────────────────────────────

  describe('SMS (FR-HIS-16, FR-MIJ-10)', () => {
    let owner: LoggedIn;
    beforeAll(async () => {
      owner = await ownerSession(ctx);
      await ctx.prisma.company.update({
        where: { id: owner.companyId },
        data: { name: 'Multi shop' },
      });
    });

    it('template: default, save, validation, permissions', async () => {
      const def = await ok(a.get('/settings/sms-template', owner), 200);
      expect(def).toMatchObject({
        isDefault: true,
        updatedAt: null,
        provider: 'log',
        variables: ['name', 'debt', 'currency', 'dueDate', 'company'],
      });
      expectProblem(
        await a.put('/settings/sms-template', { text: 'Salom {ism}' }, owner),
        409,
        'TEMPLATE_INVALID',
      );
      expectProblem(await a.put('/settings/sms-template', { text: '' }, owner), 400, 'VALIDATION');
      const saved = await ok(
        a.put(
          '/settings/sms-template',
          { text: 'Ҳурматли {name}, қарзингиз {debt} {currency}, муддат {dueDate}. {company}' },
          owner,
        ),
        200,
      );
      expect(saved).toMatchObject({ isDefault: false, updatedAt: expect.any(String) });
      const viewer = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, {
          companyId: owner.companyId,
          permissions: ['customer.view'],
        }),
      );
      expectProblem(await a.get('/settings/sms-template', viewer), 403, 'FORBIDDEN');
      const audit = await ctx.prisma.auditLog.findFirst({
        where: { companyId: owner.companyId, action: 'sms_template.update' },
      });
      expect(audit).not.toBeNull();
    });

    it('manual debt SMS renders the template and stores the message', async () => {
      const send = jest.spyOn(sender, 'send').mockResolvedValue({ providerMessageId: 'p-1' });
      const c = await customerWithDebt({ owner }, { amount: '1250000.00', due: '2026-01-05' });
      const res = await ok(a.post(`/customers/${c.id}/sms`, {}, owner));
      expect(res).toEqual([
        expect.objectContaining({
          customerId: c.id,
          status: 'SENT',
          providerMessageId: 'p-1',
          isAuto: false,
          text: `Ҳурматли ${c.name}, қарзингиз 1 250 000 so'm, муддат 05.01.2026. Multi shop`,
        }),
      ]);
      expect(send).toHaveBeenCalledWith(c.phone, res[0].text);
      const list = await ok(a.get(`/customers/${c.id}/sms`, owner), 200);
      expect(list.items.map((m: { id: string }) => m.id)).toEqual([res[0].id]);
    });

    it('manual SMS errors: PHONE_MISSING, NO_DEBT, provider failure is stored and 502', async () => {
      const noPhone = await customerWithDebt({ owner }, { phone: null, amount: '1000.00' });
      expectProblem(await a.post(`/customers/${noPhone.id}/sms`, {}, owner), 409, 'PHONE_MISSING');
      const noDebt = await customerWithDebt({ owner });
      expectProblem(await a.post(`/customers/${noDebt.id}/sms`, {}, owner), 409, 'NO_DEBT');
      expectProblem(
        await a.post(`/customers/${noDebt.id}/sms`, { currency: 'USD' }, owner),
        409,
        'NO_DEBT',
      );

      jest.spyOn(sender, 'send').mockRejectedValue(new Error('provider down'));
      const c = await customerWithDebt({ owner }, { amount: '5000.00' });
      expectProblem(await a.post(`/customers/${c.id}/sms`, {}, owner), 502, 'SMS_SEND_FAILED');
      const stored = await ctx.prisma.smsMessage.findMany({ where: { customerId: c.id } });
      expect(stored).toEqual([
        expect.objectContaining({ status: 'FAILED', error: 'provider down' }),
      ]);

      const seller = await login(
        ctx,
        await createCompanyWithUser(ctx.prisma, {
          companyId: owner.companyId,
          permissions: ['customer.view'],
        }),
      );
      expectProblem(await a.post(`/customers/${c.id}/sms`, {}, seller), 403, 'FORBIDDEN');
    });

    it('auto mode: sends once on the overdue day, only to AUTO customers with fresh overdue debt', async () => {
      const send = jest.spyOn(sender, 'send').mockResolvedValue({ providerMessageId: null });
      const yesterday = addDays(today, -1);
      const auto = await customerWithDebt(
        { owner },
        { smsMode: 'AUTO', amount: '300000.00', due: yesterday },
      );
      const manual = await customerWithDebt(
        { owner },
        { smsMode: 'MANUAL', amount: '300000.00', due: yesterday },
      );
      const old = await customerWithDebt(
        { owner },
        { smsMode: 'AUTO', amount: '300000.00', due: '2020-01-01' },
      );
      const notYet = await customerWithDebt(
        { owner },
        { smsMode: 'AUTO', amount: '300000.00', due: today },
      );
      const svc = ctx.app.get(SmsService);

      await svc.runAutoSms(today);
      await svc.runAutoSms(today);
      const msgs = await ctx.prisma.smsMessage.findMany({
        where: { customerId: { in: [auto.id, manual.id, old.id, notYet.id] } },
      });
      expect(msgs).toEqual([
        expect.objectContaining({ customerId: auto.id, isAuto: true, status: 'SENT' }),
      ]);
      expect(msgs[0].text).toContain('300 000');
      expect(send.mock.calls.filter(([phone]) => phone === auto.phone)).toHaveLength(1);

      // Ertaga: "bugun"gi qarz muddati o'tadi → notYet ga SMS; auto ga takror yo'q.
      await svc.runAutoSms(addDays(today, 1));
      const after = await ctx.prisma.smsMessage.findMany({
        where: { customerId: { in: [auto.id, notYet.id] } },
      });
      expect(after.map((m) => m.customerId).sort()).toEqual([auto.id, notYet.id].sort());
      const audit = await ctx.prisma.auditLog.count({
        where: { companyId: owner.companyId, action: 'sms.auto_send' },
      });
      expect(audit).toBe(2);
    });
  });
});
