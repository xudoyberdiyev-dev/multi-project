import { Injectable } from '@nestjs/common';
import { Currency, CustomerType, Prisma, SmsMode } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { AuthUser } from '../common/auth/auth-user';
import { notFound } from '../common/errors/api-errors';
import { BusinessError } from '../common/errors/business-error';
import { formatMoney } from '../common/money/money';
import { DEFAULT_LIMIT, decodeCursor, encodeCursor, Page } from '../common/pagination/cursor';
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
}

export interface CustomerDetail extends Customer {
  balances: CustomerBalanceView[];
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
 * Mijozlar (FR-MIJ-01..03) — Sprint 3 da minimal: ro'yxat (qidiruv), kartochka (balanslar),
 * yaratish va tahrirlash. Kartochka lentasi, to'lov va SMS — Sprint 4.
 */
@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Kursor bilan; tartib: name, id. `q` — ism yoki telefon bo'yicha. */
  async list(user: AuthUser, query: CustomerListQuery): Promise<Page<Customer>> {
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
