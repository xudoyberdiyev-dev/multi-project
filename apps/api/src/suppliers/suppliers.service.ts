import { Injectable } from '@nestjs/common';
import { Currency, DocumentType, Prisma } from '@prisma/client';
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
import {
  CounterpartyLedgerEntry,
  ledgerPage,
  postedTotals,
  TimelineItem,
  timelinePage,
} from '../documents/counterparty.queries';
import { PrismaService } from '../prisma/prisma.service';
import { SupplierInput, SupplierListQuery, SupplierPatch } from './supplier.dto';

type Tx = Prisma.TransactionClient;

export interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface SupplierBalance {
  currency: Currency;
  /** Bizning yetkazib beruvchiga qarzimiz. */
  debt: string;
}

export interface SupplierDetail extends Supplier {
  balances: SupplierBalance[];
}

/** Jami ko'rsatkichlar valyuta bo'yicha (FR-XAR-11). */
export interface SupplierTotals {
  currency: Currency;
  /** Sof kirim: kirimlar − qaytarishlar. */
  purchasesTotal: string;
  returnsTotal: string;
  /** Yetkazib beruvchiga to'lovlar (to'lov hujjatlari, qarz valyutasida). */
  paymentsTotal: string;
}

/** GET /suppliers/{id}: kartochka. */
export interface SupplierCard extends SupplierDetail {
  totals: SupplierTotals[];
}

type SupplierRow = Prisma.SupplierGetPayload<object>;

const toSupplier = (s: SupplierRow): Supplier => ({
  id: s.id,
  name: s.name,
  phone: s.phone,
  note: s.note,
  isActive: s.isActive,
  createdAt: s.createdAt.toISOString(),
});

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Kursor bilan; tartib: name, id. `q` — nom yoki telefon bo'yicha. */
  async list(user: AuthUser, query: SupplierListQuery): Promise<Page<Supplier>> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const and: Prisma.SupplierWhereInput[] = [{ companyId: user.companyId }];
    if (query.q) {
      const contains = { contains: query.q, mode: 'insensitive' as const };
      and.push({ OR: [{ name: contains }, { phone: contains }] });
    }
    if (query.cursor) {
      const c = decodeCursor(query.cursor, ['n', 'i']);
      and.push({ OR: [{ name: { gt: c.n } }, { name: c.n, id: { gt: c.i } }] });
    }
    const rows = await this.prisma.supplier.findMany({
      where: { AND: and },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: limit + 1,
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    return {
      items: page.map(toSupplier),
      nextCursor: hasMore && last ? encodeCursor({ n: last.name, i: last.id }) : null,
    };
  }

  async get(user: AuthUser, id: string, tx: Tx = this.prisma): Promise<SupplierDetail> {
    const row = await tx.supplier.findFirst({
      where: { id, companyId: user.companyId },
      include: { balances: { orderBy: { currency: 'asc' } } },
    });
    if (!row) throw notFound('Supplier not found');
    return {
      ...toSupplier(row),
      balances: row.balances.map((b) => ({ currency: b.currency, debt: formatMoney(b.debt) })),
    };
  }

  /** Kartochka (FR-XAR-11): har valyutada qarzimiz va jami kirim, qaytarish, to'lov. */
  async card(user: AuthUser, id: string): Promise<SupplierCard> {
    const detail = await this.get(user, id);
    const rows = await postedTotals(this.prisma, user.companyId, { supplierId: id }, [
      DocumentType.PURCHASE,
      DocumentType.PURCHASE_RETURN,
      DocumentType.SUPPLIER_PAYMENT,
    ]);
    const zero = new Prisma.Decimal(0);
    const currencies = [...new Set(rows.map((r) => r.currency))].sort();
    const totals = currencies.map((currency) => {
      const of = (type: DocumentType) =>
        rows.find((r) => r.currency === currency && r.type === type)?.total ?? zero;
      return {
        currency,
        purchasesTotal: formatMoney(
          of(DocumentType.PURCHASE).sub(of(DocumentType.PURCHASE_RETURN)),
        ),
        returnsTotal: formatMoney(of(DocumentType.PURCHASE_RETURN)),
        paymentsTotal: formatMoney(of(DocumentType.SUPPLIER_PAYMENT)),
      };
    });
    return { ...detail, totals };
  }

  /** Qarz tarixi (CounterpartyLedger), eng yangisi birinchi. */
  async ledger(
    user: AuthUser,
    id: string,
    query: PageQuery,
  ): Promise<Page<CounterpartyLedgerEntry>> {
    await this.get(user, id);
    return ledgerPage(this.prisma, user.companyId, { supplierId: id }, query);
  }

  /** Bitta lenta: kirim, to'lov, qaytarish, bekor qilish (FR-XAR-11). */
  async timeline(user: AuthUser, id: string, query: PageQuery): Promise<Page<TimelineItem>> {
    await this.get(user, id);
    return timelinePage(this.prisma, user.companyId, { supplierId: id }, query);
  }

  async create(user: AuthUser, input: SupplierInput): Promise<SupplierDetail> {
    return this.prisma.$transaction(async (tx) => {
      const phone = input.phone ?? null;
      if (phone && !input.confirmDuplicate) await this.assertPhoneFree(tx, user.companyId, phone);
      const row = await tx.supplier.create({
        data: {
          companyId: user.companyId,
          name: input.name,
          phone,
          note: input.note ?? null,
          isActive: input.isActive ?? true,
        },
      });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'supplier.create',
          entityType: 'Supplier',
          entityId: row.id,
          payload: input,
        },
        tx,
      );
      return this.get(user, row.id, tx);
    });
  }

  async update(user: AuthUser, id: string, input: SupplierPatch): Promise<SupplierDetail> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.supplier.findFirst({ where: { id, companyId: user.companyId } });
      if (!existing) throw notFound('Supplier not found');
      if (input.phone && input.phone !== existing.phone && !input.confirmDuplicate) {
        await this.assertPhoneFree(tx, user.companyId, input.phone, id);
      }
      await tx.supplier.update({
        where: { id },
        data: { name: input.name, phone: input.phone, note: input.note, isActive: input.isActive },
      });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'supplier.update',
          entityType: 'Supplier',
          entityId: id,
          payload: input,
        },
        tx,
      );
      return this.get(user, id, tx);
    });
  }

  /** Kompaniyada shu telefon bilan yetkazib beruvchi bo'lsa — ogohlantirish (409). */
  private async assertPhoneFree(
    tx: Tx,
    companyId: string,
    phone: string,
    exceptId?: string,
  ): Promise<void> {
    const clash = await tx.supplier.findFirst({
      where: { companyId, phone, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true, name: true },
    });
    if (clash) {
      throw new BusinessError(
        'PHONE_DUPLICATE_WARNING',
        'A supplier with this phone already exists; resend with confirmDuplicate: true to save anyway',
        [{ field: 'phone', supplierId: clash.id, name: clash.name }],
      );
    }
  }
}
