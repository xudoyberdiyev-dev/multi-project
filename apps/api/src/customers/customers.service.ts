import { Injectable } from '@nestjs/common';
import { Currency, CustomerType, DocumentType, Prisma, SmsMode } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { AuthUser } from '../common/auth/auth-user';
import { notFound } from '../common/errors/api-errors';
import { BusinessError } from '../common/errors/business-error';
import { formatMoney } from '../common/money/money';
import {
  DEFAULT_LIMIT,
  decodeCursor,
  encodeCursor,
  Page,
  PageQuery,
} from '../common/pagination/cursor';
import { formatDateOnly } from '../common/time/tashkent';
import {
  CounterpartyLedgerEntry,
  ledgerPage,
  OverdueView,
  overdueByCustomer,
  postedTotals,
  TimelineItem,
  timelinePage,
} from '../documents/counterparty.queries';
import { ExchangeRateService } from '../exchange-rates/exchange-rate.service';
import { PrismaService } from '../prisma/prisma.service';
import { CustomerInput, CustomerListQuery, CustomerPatch } from './customer.dto';

type Tx = Prisma.TransactionClient;

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  type: CustomerType;
  note: string | null;
  smsMode: SmsMode;
  defaultDueDays: number | null;
  isActive: boolean;
  createdAt: string;
}

/** Qarz va avans har valyutada alohida (FR-MIJ-03). */
export interface CustomerBalanceView {
  currency: Currency;
  debt: string;
  advance: string;
  /** Muddati o'tgan qism (FR-MIJ-02); kartochka va ro'yxatda. */
  overdueDebt?: string;
  /** Eng eski o'tgan muddat `YYYY-MM-DD` (muddati o'tgan qarz bo'lmasa null). */
  oldestDueDate?: string | null;
}

export interface CustomerDetail extends Customer {
  balances: CustomerBalanceView[];
}

/** Ro'yxat qatori: mijoz va balanslari (muddati o'tgan qism bilan). */
export interface CustomerListItem extends Customer {
  balances: CustomerBalanceView[];
}

/** Jami ko'rsatkichlar valyuta bo'yicha (FR-MIJ-09). */
export interface CustomerTotals {
  currency: Currency;
  /** Sof xarid: savdolar − qaytarishlar. */
  salesTotal: string;
  returnsTotal: string;
  /** Foyda (faqat `cost.view` bilan): savdo + almashtirish − qaytarish. */
  profit?: string;
}

/** GET /customers/{id}: kartochka (FR-MIJ-03, -09). */
export interface CustomerCard extends CustomerDetail {
  totals: CustomerTotals[];
}

type BalanceRow = { currency: Currency; debt: Prisma.Decimal; advance: Prisma.Decimal };

function balanceView(
  b: BalanceRow,
  overdue: Map<Currency, OverdueView> | undefined,
): CustomerBalanceView {
  const o = overdue?.get(b.currency);
  return {
    currency: b.currency,
    debt: formatMoney(b.debt),
    advance: formatMoney(b.advance),
    overdueDebt: formatMoney(o?.amount ?? 0),
    oldestDueDate: o?.oldestDueDate ? formatDateOnly(o.oldestDueDate) : null,
  };
}

type CustomerRow = Prisma.CustomerGetPayload<object>;

export const toCustomer = (c: CustomerRow): Customer => ({
  id: c.id,
  name: c.name,
  phone: c.phone,
  type: c.type,
  note: c.note,
  smsMode: c.smsMode,
  defaultDueDays: c.defaultDueDays,
  isActive: c.isActive,
  createdAt: c.createdAt.toISOString(),
});

/**
 * Mijozlar (FR-MIJ-01..03, -09): ro'yxat (qidiruv, qarz bo'yicha saralash), kartochka (balanslar,
 * muddati o'tgan qarz, jami xarid va foyda), ledger va hujjatlar lentasi, yaratish va tahrirlash.
 */
@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly rates: ExchangeRateService,
  ) {}

  /**
   * Kursor bilan; `sort=name` (odatiy): name, id; `sort=debt`: qarz kamayish tartibida (dollar
   * qarzi oxirgi kurs bilan so'mga o'girib solishtiriladi), id. `q` — ism yoki telefon bo'yicha.
   */
  async list(user: AuthUser, query: CustomerListQuery): Promise<Page<CustomerListItem>> {
    const page =
      query.sort === 'debt'
        ? await this.listByDebt(user, query)
        : await this.listByName(user, query);
    const ids = page.items.map((c) => c.id);
    const balances = await this.prisma.customerBalance.findMany({
      where: { companyId: user.companyId, customerId: { in: ids } },
      orderBy: { currency: 'asc' },
    });
    const overdue = await overdueByCustomer(this.prisma, user.companyId, ids);
    return {
      items: page.items.map((c) => ({
        ...c,
        balances: balances
          .filter((b) => b.customerId === c.id)
          .map((b) => balanceView(b, overdue.get(c.id))),
      })),
      nextCursor: page.nextCursor,
    };
  }

  private async listByDebt(user: AuthUser, query: CustomerListQuery): Promise<Page<Customer>> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const rate = (await this.rates.latestRate(this.prisma)) ?? new Prisma.Decimal(0);
    const filters: Prisma.Sql[] = [Prisma.sql`c."companyId" = ${user.companyId}::uuid`];
    if (query.q) {
      const like = `%${query.q}%`;
      filters.push(Prisma.sql`(c.name ILIKE ${like} OR c.phone ILIKE ${like})`);
    }
    if (query.type) filters.push(Prisma.sql`c.type = ${query.type}::"CustomerType"`);
    const score = Prisma.sql`COALESCE(SUM(CASE WHEN cb.currency = 'USD'::"Currency"
      THEN ROUND(cb.debt * ${rate}::numeric, 2) ELSE cb.debt END), 0)`;
    let having = Prisma.empty;
    if (query.cursor) {
      const c = decodeCursor(query.cursor, ['s', 'i']);
      having = Prisma.sql`HAVING ${score} < ${c.s}::numeric
        OR (${score} = ${c.s}::numeric AND c.id > ${c.i}::uuid)`;
    }
    const rows = await this.prisma.$queryRaw<{ id: string; score: Prisma.Decimal }[]>`
      SELECT c.id, ${score} AS score
      FROM "Customer" c
      LEFT JOIN "CustomerBalance" cb ON cb."customerId" = c.id
      WHERE ${Prisma.join(filters, ' AND ')}
      GROUP BY c.id
      ${having}
      ORDER BY score DESC, c.id ASC
      LIMIT ${limit + 1}`;
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const found = await this.prisma.customer.findMany({
      where: { id: { in: page.map((r) => r.id) } },
    });
    const byId = new Map(found.map((c) => [c.id, c]));
    const last = page[page.length - 1];
    return {
      items: page.map((r) => toCustomer(byId.get(r.id) as CustomerRow)),
      nextCursor:
        hasMore && last
          ? encodeCursor({ s: new Prisma.Decimal(last.score).toFixed(2), i: last.id })
          : null,
    };
  }

  private async listByName(user: AuthUser, query: CustomerListQuery): Promise<Page<Customer>> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const and: Prisma.CustomerWhereInput[] = [{ companyId: user.companyId }];
    if (query.q) {
      const contains = { contains: query.q, mode: 'insensitive' as const };
      and.push({ OR: [{ name: contains }, { phone: contains }] });
    }
    if (query.type) and.push({ type: query.type });
    if (query.cursor) {
      const c = decodeCursor(query.cursor, ['n', 'i']);
      and.push({ OR: [{ name: { gt: c.n } }, { name: c.n, id: { gt: c.i } }] });
    }
    const rows = await this.prisma.customer.findMany({
      where: { AND: and },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: limit + 1,
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    return {
      items: page.map(toCustomer),
      nextCursor: hasMore && last ? encodeCursor({ n: last.name, i: last.id }) : null,
    };
  }

  async get(user: AuthUser, id: string, tx: Tx = this.prisma): Promise<CustomerDetail> {
    const row = await tx.customer.findFirst({
      where: { id, companyId: user.companyId },
      include: { balances: { orderBy: { currency: 'asc' } } },
    });
    if (!row) throw notFound('Customer not found');
    return {
      ...toCustomer(row),
      balances: row.balances.map((b) => ({
        currency: b.currency,
        debt: formatMoney(b.debt),
        advance: formatMoney(b.advance),
      })),
    };
  }

  /**
   * Kartochka (FR-MIJ-03, -09): har valyutada qarz va avans (muddati o'tgan qism bilan) va jami
   * ko'rsatkichlar. Foyda faqat `cost.view` huquqi bilan.
   */
  async card(user: AuthUser, id: string): Promise<CustomerCard> {
    const detail = await this.get(user, id);
    const overdue = (await overdueByCustomer(this.prisma, user.companyId, [id])).get(id);
    const balances = await this.prisma.customerBalance.findMany({
      where: { customerId: id },
      orderBy: { currency: 'asc' },
    });
    const rows = await postedTotals(this.prisma, user.companyId, { customerId: id }, [
      DocumentType.SALE,
      DocumentType.SALE_RETURN,
      DocumentType.EXCHANGE,
    ]);
    const showProfit = user.permissions.has('cost.view');
    const currencies = [...new Set(rows.map((r) => r.currency))].sort();
    const totals = currencies.map((currency) => {
      const of = (type: DocumentType) =>
        rows.find((r) => r.currency === currency && r.type === type) ?? {
          total: new Prisma.Decimal(0),
          costTotal: new Prisma.Decimal(0),
        };
      const sale = of(DocumentType.SALE);
      const ret = of(DocumentType.SALE_RETURN);
      const exch = of(DocumentType.EXCHANGE);
      const profit = sale.total
        .sub(sale.costTotal)
        .sub(exch.costTotal)
        .sub(ret.total.sub(ret.costTotal));
      const view: CustomerTotals = {
        currency,
        salesTotal: formatMoney(sale.total.sub(ret.total)),
        returnsTotal: formatMoney(ret.total),
      };
      if (showProfit) view.profit = formatMoney(profit);
      return view;
    });
    return {
      ...detail,
      balances: balances.map((b) => balanceView(b, overdue)),
      totals,
    };
  }

  /** Qarz/avans tarixi (CounterpartyLedger), eng yangisi birinchi. */
  async ledger(
    user: AuthUser,
    id: string,
    query: PageQuery,
  ): Promise<Page<CounterpartyLedgerEntry>> {
    await this.get(user, id);
    return ledgerPage(this.prisma, user.companyId, { customerId: id }, query);
  }

  /** Hujjatlar lentasi: savdo, to'lov, qaytarish, almashtirish, tuzatish (FR-MIJ-09). */
  async timeline(user: AuthUser, id: string, query: PageQuery): Promise<Page<TimelineItem>> {
    await this.get(user, id);
    return timelinePage(this.prisma, user.companyId, { customerId: id }, query);
  }

  async create(user: AuthUser, input: CustomerInput): Promise<CustomerDetail> {
    return this.prisma.$transaction(async (tx) => {
      const phone = input.phone ?? null;
      if (phone && !input.confirmDuplicate) await this.assertPhoneFree(tx, user.companyId, phone);
      const row = await tx.customer.create({
        data: {
          companyId: user.companyId,
          name: input.name,
          phone,
          type: input.type,
          note: input.note ?? null,
          smsMode: input.smsMode ?? SmsMode.MANUAL,
          defaultDueDays: input.defaultDueDays ?? null,
          isActive: input.isActive ?? true,
        },
      });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'customer.create',
          entityType: 'Customer',
          entityId: row.id,
          payload: input,
        },
        tx,
      );
      return this.get(user, row.id, tx);
    });
  }

  async update(user: AuthUser, id: string, input: CustomerPatch): Promise<CustomerDetail> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.customer.findFirst({ where: { id, companyId: user.companyId } });
      if (!existing) throw notFound('Customer not found');
      if (input.phone && input.phone !== existing.phone && !input.confirmDuplicate) {
        await this.assertPhoneFree(tx, user.companyId, input.phone, id);
      }
      await tx.customer.update({
        where: { id },
        data: {
          name: input.name,
          phone: input.phone,
          type: input.type,
          note: input.note,
          smsMode: input.smsMode,
          defaultDueDays: input.defaultDueDays,
          isActive: input.isActive,
        },
      });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'customer.update',
          entityType: 'Customer',
          entityId: id,
          payload: input,
        },
        tx,
      );
      return this.get(user, id, tx);
    });
  }

  /** Kompaniyada shu telefon bilan mijoz bo'lsa — ogohlantirish (409, FR-MIJ-01). */
  private async assertPhoneFree(
    tx: Tx,
    companyId: string,
    phone: string,
    exceptId?: string,
  ): Promise<void> {
    const clash = await tx.customer.findFirst({
      where: { companyId, phone, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true, name: true },
    });
    if (clash) {
      throw new BusinessError(
        'PHONE_DUPLICATE_WARNING',
        'A customer with this phone already exists; resend with confirmDuplicate: true to save anyway',
        [{ field: 'phone', customerId: clash.id, name: clash.name }],
      );
    }
  }
}
