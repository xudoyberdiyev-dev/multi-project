import { Currency, Prisma } from '@prisma/client';
import { dec } from '../common/money/convert';

type Tx = Prisma.TransactionClient;
type D = Prisma.Decimal;

/** Mijozning bir valyutadagi ochiq qarzi: jami, muddati o'tgan qismi va muddatlar. */
export interface CustomerDebtSummary {
  customerId: string;
  currency: Currency;
  /** Ochiq qarz yozuvlari qoldig'i (= `CustomerBalance.debt`, ADR-011 invarianti). */
  debt: D;
  /** Muddati bugundan oldin bo'lgan qism (FR-MIJ-02). */
  overdue: D;
  /** Ochiq qarzlarning eng eski muddati (muddatsizlar hisobga olinmaydi). */
  oldestDueDate: Date | null;
  /** Muddati o'tgan qarzlarning eng eski muddati. */
  oldestOverdueDate: Date | null;
}

/**
 * Mijozlar ochiq qarzlari (FR-MIJ-02, FR-HIS-10, FR-HIS-15): har ochiq qarz yozuvining
 * taqsimlanmagan qoldig'i (`DebtAllocation`), mijoz va valyuta bo'yicha yig'indi.
 * `customerIds` berilmasa — kompaniyaning barcha mijozlari. `today` — Toshkent kuni (`@db.Date`).
 */
export async function customerDebtSummaries(
  tx: Tx,
  companyId: string,
  today: Date,
  opts: { customerIds?: string[]; currency?: Currency } = {},
): Promise<CustomerDebtSummary[]> {
  const filters: Prisma.Sql[] = [];
  if (opts.customerIds) {
    if (!opts.customerIds.length) return [];
    filters.push(Prisma.sql`AND l."customerId" = ANY(${opts.customerIds}::uuid[])`);
  }
  if (opts.currency) filters.push(Prisma.sql`AND l.currency = ${opts.currency}::"Currency"`);
  const rows = await tx.$queryRaw<
    {
      customerId: string;
      currency: Currency;
      debt: D;
      overdue: D;
      oldestDueDate: Date | null;
      oldestOverdueDate: Date | null;
    }[]
  >`
    SELECT o."customerId", o.currency,
           SUM(o.remaining) AS debt,
           COALESCE(SUM(o.remaining) FILTER (WHERE o."dueDate" < ${today}), 0) AS overdue,
           MIN(o."dueDate") AS "oldestDueDate",
           MIN(o."dueDate") FILTER (WHERE o."dueDate" < ${today}) AS "oldestOverdueDate"
    FROM (
      SELECT l."customerId", l.currency::text AS currency, l."dueDate",
             l.amount - COALESCE(SUM(a.amount), 0) AS remaining
      FROM "CounterpartyLedger" l
      LEFT JOIN "DebtAllocation" a ON a."debitEntryId" = l.id
      WHERE l."companyId" = ${companyId}::uuid AND l."customerId" IS NOT NULL
        AND l.kind = 'DEBT'::"LedgerKind" AND l.amount > 0 ${sqlAll(filters)}
      GROUP BY l.id
      HAVING l.amount - COALESCE(SUM(a.amount), 0) > 0
    ) o
    GROUP BY o."customerId", o.currency`;
  return rows.map((r) => ({
    ...r,
    debt: dec(r.debt),
    overdue: dec(r.overdue),
  }));
}

/** Bo'sh bo'lishi mumkin bo'lgan SQL bo'laklarini birlashtiradi. */
export function sqlAll(parts: Prisma.Sql[], separator = ' '): Prisma.Sql {
  return parts.length ? Prisma.join(parts, separator) : Prisma.empty;
}
