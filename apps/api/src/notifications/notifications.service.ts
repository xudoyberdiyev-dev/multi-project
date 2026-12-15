import { Injectable, Logger } from '@nestjs/common';
import { Currency, NotificationType, Prisma } from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { notFound } from '../common/errors/api-errors';
import { uuidv7 } from '../common/ids/uuid7';
import { dec } from '../common/money/convert';
import { DEFAULT_LIMIT, decodeCursor, encodeCursor, Page } from '../common/pagination/cursor';
import { dateOnly, formatDateOnly, tashkentDate } from '../common/time/tashkent';
import { customerDebtSummaries } from '../documents/debt.queries';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { PushNotificationSource } from '../push/push-messages';
import { lowStockRows } from '../stock/low-stock.queries';
import { NotificationListQuery } from './notifications.dto';

type Tx = Prisma.TransactionClient;

export interface NotificationView {
  id: string;
  type: NotificationType;
  payload: Prisma.JsonValue;
  readAt: string | null;
  createdAt: string;
}

/** Eslatmadagi ro'yxatlar uzunligi (to'liq ro'yxat — hisobotlarda). */
const OVERDUE_TOP = 10;
const LOW_STOCK_TOP = 20;

export interface DailyResult {
  companies: number;
  created: number;
}

/**
 * Ilova ichidagi eslatmalar (FR-HIS-15). Kunlik ish (08:00, Toshkent) har kompaniya uchun turi
 * bo'yicha bitta yig'ma eslatma yaratadi: muddati o'tgan qarzlar, kam qoldiq, eskirgan kurs.
 * Takrorlanmaydi: bir kun × tur — bitta yozuv (`payload.date`), kompaniya advisory qulfi ostida.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
  ) {}

  async list(user: AuthUser, query: NotificationListQuery): Promise<Page<NotificationView>> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const where: Prisma.NotificationWhereInput = { companyId: user.companyId };
    if (query.unreadOnly === 'true') where.readAt = null;
    if (query.cursor) {
      const c = decodeCursor(query.cursor, ['t', 'i']);
      const t = new Date(c.t);
      where.OR = [{ createdAt: { lt: t } }, { createdAt: t, id: { lt: c.i } }];
    }
    const rows = await this.prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    return {
      items: page.map(toView),
      nextCursor:
        hasMore && last ? encodeCursor({ t: last.createdAt.toISOString(), i: last.id }) : null,
    };
  }

  async unreadCount(user: AuthUser): Promise<{ count: number }> {
    const count = await this.prisma.notification.count({
      where: { companyId: user.companyId, readAt: null },
    });
    return { count };
  }

  async markRead(user: AuthUser, id: string): Promise<void> {
    const res = await this.prisma.notification.updateMany({
      where: { id, companyId: user.companyId, readAt: null },
      data: { readAt: new Date() },
    });
    if (res.count) return;
    const exists = await this.prisma.notification.count({
      where: { id, companyId: user.companyId },
    });
    if (!exists) throw notFound('Notification not found');
  }

  async markAllRead(user: AuthUser): Promise<{ updated: number }> {
    const res = await this.prisma.notification.updateMany({
      where: { companyId: user.companyId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: res.count };
  }

  /** Kunlik ish: barcha kompaniyalar uchun (xato bitta kompaniyani to'xtatadi, boshqalarini emas). */
  async runDaily(date: string = tashkentDate()): Promise<DailyResult> {
    const companies = await this.prisma.company.findMany({ select: { id: true } });
    let created = 0;
    for (const c of companies) {
      try {
        created += await this.generateFor(c.id, date);
      } catch (err) {
        this.logger.error(
          `notifications for company ${c.id} failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    return { companies: companies.length, created };
  }

  /**
   * Bitta kompaniya uchun `date` kunining eslatmalari; yaratilganlar soni. Yangi eslatmalar
   * tranzaksiya yopilgandan keyin push navbatiga qo'yiladi (docs/sprint-6.md).
   */
  async generateFor(companyId: string, date: string): Promise<number> {
    const created = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`notify:${companyId}`}))`;
      const out: PushNotificationSource[] = [];
      const add = (n: PushNotificationSource | null) => n && out.push(n);
      const overdue = await this.overduePayload(tx, companyId, date);
      if (overdue)
        add(await this.create(tx, companyId, NotificationType.OVERDUE_DEBT, date, overdue));
      const low = await this.lowStockPayload(tx, companyId, date);
      if (low) add(await this.create(tx, companyId, NotificationType.LOW_STOCK, date, low));
      const stale = await this.ratePayload(tx, date);
      if (stale) add(await this.create(tx, companyId, NotificationType.RATE_STALE, date, stale));
      return out;
    });
    this.push.enqueueForNotifications(companyId, created);
    return created.length;
  }

  private async create(
    tx: Tx,
    companyId: string,
    type: NotificationType,
    date: string,
    payload: Prisma.InputJsonObject,
  ): Promise<PushNotificationSource | null> {
    const exists = await tx.notification.count({
      where: { companyId, type, payload: { path: ['date'], equals: date } },
    });
    if (exists) return null;
    return tx.notification.create({
      data: { id: uuidv7(), companyId, type, payload },
      select: { id: true, type: true, payload: true },
    });
  }

  private async overduePayload(
    tx: Tx,
    companyId: string,
    date: string,
  ): Promise<Prisma.InputJsonObject | null> {
    const overdue = (await customerDebtSummaries(tx, companyId, dateOnly(date))).filter((d) =>
      d.overdue.gt(0),
    );
    if (!overdue.length) return null;
    const ids = [...new Set(overdue.map((d) => d.customerId))];
    const customers = await tx.customer.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, phone: true },
    });
    const names = new Map(customers.map((c) => [c.id, c]));
    const totals = [Currency.UZS, Currency.USD].map((currency) => ({
      currency,
      amount: overdue
        .filter((d) => d.currency === currency)
        .reduce((s, d) => s.add(d.overdue), dec(0))
        .toFixed(2),
    }));
    const top = [...overdue]
      .sort((a, b) => b.overdue.cmp(a.overdue) || a.customerId.localeCompare(b.customerId))
      .slice(0, OVERDUE_TOP)
      .map((d) => ({
        customerId: d.customerId,
        name: names.get(d.customerId)?.name ?? '',
        phone: names.get(d.customerId)?.phone ?? null,
        currency: d.currency,
        overdue: d.overdue.toFixed(2),
        oldestDueDate: d.oldestOverdueDate ? formatDateOnly(d.oldestOverdueDate) : null,
      }));
    return { date, count: ids.length, totals, customers: top };
  }

  private async lowStockPayload(
    tx: Tx,
    companyId: string,
    date: string,
  ): Promise<Prisma.InputJsonObject | null> {
    const rows = await lowStockRows(tx, companyId);
    if (!rows.length) return null;
    return {
      date,
      count: rows.length,
      items: rows.slice(0, LOW_STOCK_TOP).map((r) => ({ ...r })),
    };
  }

  private async ratePayload(tx: Tx, date: string): Promise<Prisma.InputJsonObject | null> {
    const row = await tx.exchangeRate.findFirst({
      where: { currency: Currency.USD },
      orderBy: { date: 'desc' },
    });
    const rateDate = row ? formatDateOnly(row.date) : null;
    if (rateDate && rateDate >= date) return null;
    return { date, rateDate, rate: row ? row.rate.toFixed(4) : null };
  }
}

function toView(n: {
  id: string;
  type: NotificationType;
  payload: Prisma.JsonValue;
  readAt: Date | null;
  createdAt: Date;
}): NotificationView {
  return {
    id: n.id,
    type: n.type,
    payload: n.payload,
    readAt: n.readAt ? n.readAt.toISOString() : null,
    createdAt: n.createdAt.toISOString(),
  };
}
