import { Inject, Injectable, Logger } from '@nestjs/common';
import { Currency, Prisma, SmsStatus } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { AuthUser } from '../common/auth/auth-user';
import { ApiError, notFound } from '../common/errors/api-errors';
import { BusinessError } from '../common/errors/business-error';
import { uuidv7 } from '../common/ids/uuid7';
import { formatMoney } from '../common/money/money';
import {
  DEFAULT_LIMIT,
  decodeCursor,
  encodeCursor,
  Page,
  PageQuery,
} from '../common/pagination/cursor';
import { dateOnly, formatDateOnly, tashkentDate, tashkentDayStart } from '../common/time/tashkent';
import { customerDebtSummaries } from '../documents/debt.queries';
import { PrismaService } from '../prisma/prisma.service';
import { SMS_SENDER, SmsSender } from './sms-sender';
import {
  assertValidTemplate,
  DEFAULT_SMS_TEMPLATE,
  formatSmsAmount,
  formatSmsDate,
  renderTemplate,
  SMS_VARIABLES,
  smsCurrency,
} from './sms-template';

type Tx = Prisma.TransactionClient;

export interface SmsTemplateView {
  text: string;
  variables: string[];
  /** Egasi hali saqlamagan — standart matn. */
  isDefault: boolean;
  updatedAt: string | null;
  /** Joriy provayder: `eskiz` yoki `log` (env sozlanmagan — SMS faqat log'ga yoziladi). */
  provider: string;
}

export interface SmsMessageView {
  id: string;
  customerId: string;
  phone: string;
  text: string;
  status: SmsStatus;
  providerMessageId: string | null;
  error: string | null;
  isAuto: boolean;
  createdAt: string;
  sentAt: string | null;
}

export interface AutoSmsResult {
  sent: number;
  failed: number;
  skipped: number;
}

/** Avtomatik rejim: muddati shu kunlar ichida o'tgan qarzlar uchun (server to'xtab qolsa ham). */
export const AUTO_SMS_WINDOW_DAYS = 3;

interface Planned {
  id: string;
  phone: string;
  text: string;
}

/**
 * Qarz SMS'i (FR-MIJ-10) va SMS shabloni (FR-HIS-16). Har SMS `SmsMessage` da holati bilan
 * saqlanadi: avval QUEUED (qisqa tranzaksiyada, audit bilan), so'ng provayder javobiga ko'ra
 * SENT yoki FAILED. Tarmoq so'rovi tranzaksiyadan tashqarida.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(SMS_SENDER) private readonly sender: SmsSender,
  ) {}

  async getTemplate(user: AuthUser): Promise<SmsTemplateView> {
    const row = await this.prisma.smsTemplate.findUnique({ where: { companyId: user.companyId } });
    return this.templateView(row);
  }

  async saveTemplate(user: AuthUser, text: string): Promise<SmsTemplateView> {
    assertValidTemplate(text);
    const row = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.smsTemplate.upsert({
        where: { companyId: user.companyId },
        create: { companyId: user.companyId, text },
        update: { text },
      });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'sms_template.update',
          entityType: 'SmsTemplate',
          entityId: user.companyId,
          payload: { text },
        },
        tx,
      );
      return saved;
    });
    return this.templateView(row);
  }

  /**
   * Qo'lda qarz SMS'i (FR-MIJ-10): qarzi bor har valyuta uchun bitta SMS (`currency` berilsa —
   * faqat shu valyuta). Telefon yo'q — 409 PHONE_MISSING; qarz yo'q — 409 NO_DEBT.
   * Provayder rad etsa — xabar FAILED bo'lib saqlanadi va 502 SMS_SEND_FAILED.
   */
  async sendDebtSms(
    user: AuthUser,
    customerId: string,
    currency?: Currency,
  ): Promise<SmsMessageView[]> {
    const cid = user.companyId;
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, companyId: cid },
      include: { company: { select: { name: true } } },
    });
    if (!customer) throw notFound('Customer not found');
    const phone = customer.phone?.trim();
    if (!phone) throw new BusinessError('PHONE_MISSING');

    const today = dateOnly(tashkentDate());
    const debts = await customerDebtSummaries(this.prisma, cid, today, {
      customerIds: [customerId],
      currency,
    });
    const withDebt = debts
      .filter((d) => d.debt.gt(0))
      .sort((a, b) => a.currency.localeCompare(b.currency));
    if (!withDebt.length) throw new BusinessError('NO_DEBT');

    const template = await this.templateText(this.prisma, cid);
    const planned = await this.prisma.$transaction(async (tx) => {
      const out: Planned[] = [];
      for (const d of withDebt) {
        const due = d.oldestDueDate ? formatDateOnly(d.oldestDueDate) : null;
        out.push(
          await this.queue(tx, cid, customerId, phone, false, template, {
            name: customer.name,
            debt: formatSmsAmount(d.debt.toFixed(2)),
            currency: smsCurrency(d.currency),
            dueDate: formatSmsDate(due),
            company: customer.company.name,
          }),
        );
      }
      await this.audit.log(
        {
          companyId: cid,
          userId: user.userId,
          action: 'sms.send',
          entityType: 'Customer',
          entityId: customerId,
          payload: {
            messageIds: out.map((p) => p.id),
            currencies: withDebt.map((d) => d.currency),
            debts: withDebt.map((d) => ({ currency: d.currency, debt: formatMoney(d.debt) })),
          },
        },
        tx,
      );
      return out;
    });

    const results = await this.deliver(planned);
    const failed = results.filter((r) => r.status === SmsStatus.FAILED);
    if (failed.length) {
      throw new ApiError(
        'SMS_SEND_FAILED',
        failed.map((f) => f.error ?? 'failed').join('; '),
        failed.map((f) => ({ field: 'smsMessageId', message: f.id })),
      );
    }
    return results;
  }

  async listForCustomer(
    user: AuthUser,
    customerId: string,
    query: PageQuery,
  ): Promise<Page<SmsMessageView>> {
    const exists = await this.prisma.customer.count({
      where: { id: customerId, companyId: user.companyId },
    });
    if (!exists) throw notFound('Customer not found');
    const limit = query.limit ?? DEFAULT_LIMIT;
    const where: Prisma.SmsMessageWhereInput = { companyId: user.companyId, customerId };
    if (query.cursor) {
      const c = decodeCursor(query.cursor, ['t', 'i']);
      const t = new Date(c.t);
      where.OR = [{ createdAt: { lt: t } }, { createdAt: t, id: { lt: c.i } }];
    }
    const rows = await this.prisma.smsMessage.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    return {
      items: page.map(toSmsView),
      nextCursor:
        hasMore && last ? encodeCursor({ t: last.createdAt.toISOString(), i: last.id }) : null,
    };
  }

  /**
   * Avtomatik qarz SMS'i (FR-MIJ-10): `smsMode = AUTO`, faol, telefoni bor mijozlarga — qarzi
   * muddati o'tgan kuni. "Yangi o'tgan" qarz — muddati oxirgi `AUTO_SMS_WINDOW_DAYS` kun ichida
   * bo'lgan ochiq qarz yozuvi. Mijozga shu yozuvlarning eng kechi o'tgan kundan beri avtomatik SMS
   * (QUEUED/SENT) ketgan bo'lsa — o'tkazib yuboriladi (kuniga bir marta, takrorsiz). Bir nechta
   * instans bir vaqtda ishlasa ham mijoz bo'yicha advisory qulf takrorni oldini oladi.
   */
  async runAutoSms(todayIso: string = tashkentDate()): Promise<AutoSmsResult> {
    const today = dateOnly(todayIso);
    const windowStart = new Date(today.getTime() - AUTO_SMS_WINDOW_DAYS * 86_400_000);
    const rows = await this.prisma.$queryRaw<
      { companyId: string; customerId: string; currency: Currency; latestDue: Date }[]
    >`
      SELECT o."companyId", o."customerId", o.currency, MAX(o."dueDate") AS "latestDue"
      FROM (
        SELECT l."companyId", l."customerId", l.currency::text AS currency, l."dueDate"
        FROM "CounterpartyLedger" l
        JOIN "Customer" c ON c.id = l."customerId"
        LEFT JOIN "DebtAllocation" a ON a."debitEntryId" = l.id
        WHERE c."smsMode" = 'AUTO'::"SmsMode" AND c."isActive"
          AND COALESCE(TRIM(c.phone), '') <> ''
          AND l.kind = 'DEBT'::"LedgerKind" AND l.amount > 0
          AND l."dueDate" < ${today} AND l."dueDate" >= ${windowStart}
        GROUP BY l.id
        HAVING l.amount - COALESCE(SUM(a.amount), 0) > 0
      ) o
      GROUP BY o."companyId", o."customerId", o.currency
      ORDER BY o."companyId", o."customerId", o.currency`;

    const byCustomer = new Map<string, { companyId: string; latestDue: Date }>();
    for (const r of rows) {
      const cur = byCustomer.get(r.customerId);
      if (!cur || r.latestDue > cur.latestDue) {
        byCustomer.set(r.customerId, { companyId: r.companyId, latestDue: r.latestDue });
      }
    }

    const result: AutoSmsResult = { sent: 0, failed: 0, skipped: 0 };
    for (const [customerId, info] of byCustomer) {
      try {
        const planned = await this.planAuto(customerId, info.companyId, info.latestDue, today);
        if (!planned.length) {
          result.skipped += 1;
          continue;
        }
        for (const r of await this.deliver(planned)) {
          if (r.status === SmsStatus.SENT) result.sent += 1;
          else result.failed += 1;
        }
      } catch (err) {
        result.failed += 1;
        this.logger.error(
          `auto sms for customer ${customerId} failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    return result;
  }

  /** Bitta mijoz uchun avtomatik SMS'larni navbatga qo'yadi (takror bo'lsa — bo'sh ro'yxat). */
  private planAuto(
    customerId: string,
    companyId: string,
    latestDue: Date,
    today: Date,
  ): Promise<Planned[]> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`sms-auto:${customerId}`}))`;
      // Qarz muddati o'tgan birinchi kun = muddatdan keyingi kun.
      const overdueSince = formatDateOnly(new Date(latestDue.getTime() + 86_400_000));
      const already = await tx.smsMessage.count({
        where: {
          customerId,
          isAuto: true,
          status: { in: [SmsStatus.QUEUED, SmsStatus.SENT] },
          createdAt: { gte: tashkentDayStart(overdueSince) },
        },
      });
      if (already) return [];
      const customer = await tx.customer.findUniqueOrThrow({
        where: { id: customerId },
        include: { company: { select: { name: true } } },
      });
      const phone = customer.phone?.trim();
      if (!phone) return [];
      const debts = (
        await customerDebtSummaries(tx, companyId, today, { customerIds: [customerId] })
      )
        .filter((d) => d.overdue.gt(0))
        .sort((a, b) => a.currency.localeCompare(b.currency));
      const template = await this.templateText(tx, companyId);
      const out: Planned[] = [];
      for (const d of debts) {
        const due = d.oldestOverdueDate ? formatDateOnly(d.oldestOverdueDate) : null;
        out.push(
          await this.queue(tx, companyId, customerId, phone, true, template, {
            name: customer.name,
            debt: formatSmsAmount(d.debt.toFixed(2)),
            currency: smsCurrency(d.currency),
            dueDate: formatSmsDate(due),
            company: customer.company.name,
          }),
        );
      }
      if (out.length) {
        await this.audit.log(
          {
            companyId,
            userId: null,
            action: 'sms.auto_send',
            entityType: 'Customer',
            entityId: customerId,
            payload: { messageIds: out.map((p) => p.id), currencies: debts.map((d) => d.currency) },
          },
          tx,
        );
      }
      return out;
    });
  }

  private async queue(
    tx: Tx,
    companyId: string,
    customerId: string,
    phone: string,
    isAuto: boolean,
    template: string,
    values: Parameters<typeof renderTemplate>[1],
  ): Promise<Planned> {
    const id = uuidv7();
    const text = renderTemplate(template, values);
    await tx.smsMessage.create({
      data: { id, companyId, customerId, phone, text, isAuto, status: SmsStatus.QUEUED },
    });
    return { id, phone, text };
  }

  /** Navbatdagi xabarlarni provayderga yuboradi va holatini yozadi. */
  private async deliver(planned: Planned[]): Promise<SmsMessageView[]> {
    const out: SmsMessageView[] = [];
    for (const p of planned) {
      let data: Prisma.SmsMessageUpdateInput;
      try {
        const res = await this.sender.send(p.phone, p.text);
        data = {
          status: SmsStatus.SENT,
          providerMessageId: res.providerMessageId,
          sentAt: new Date(),
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        data = { status: SmsStatus.FAILED, error: message.slice(0, 500) };
      }
      const row = await this.prisma.smsMessage.update({ where: { id: p.id }, data });
      out.push(toSmsView(row));
    }
    return out;
  }

  private async templateText(tx: Tx, companyId: string): Promise<string> {
    const row = await tx.smsTemplate.findUnique({ where: { companyId } });
    return row?.text ?? DEFAULT_SMS_TEMPLATE;
  }

  private templateView(row: { text: string; updatedAt: Date } | null): SmsTemplateView {
    return {
      text: row?.text ?? DEFAULT_SMS_TEMPLATE,
      variables: [...SMS_VARIABLES],
      isDefault: !row,
      updatedAt: row ? row.updatedAt.toISOString() : null,
      provider: this.sender.provider,
    };
  }
}

function toSmsView(r: {
  id: string;
  customerId: string;
  phone: string;
  text: string;
  status: SmsStatus;
  providerMessageId: string | null;
  error: string | null;
  isAuto: boolean;
  createdAt: Date;
  sentAt: Date | null;
}): SmsMessageView {
  return {
    id: r.id,
    customerId: r.customerId,
    phone: r.phone,
    text: r.text,
    status: r.status,
    providerMessageId: r.providerMessageId,
    error: r.error,
    isAuto: r.isAuto,
    createdAt: r.createdAt.toISOString(),
    sentAt: r.sentAt ? r.sentAt.toISOString() : null,
  };
}
