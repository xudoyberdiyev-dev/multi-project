import {
  Currency,
  DocumentStatus,
  DocumentType,
  LedgerKind,
  PaymentMethod,
  Prisma,
} from '@prisma/client';
import { dec } from '../common/money/convert';
import { formatMoney, formatUnit } from '../common/money/money';
import {
  DEFAULT_LIMIT,
  decodeCursor,
  encodeCursor,
  Page,
  PageQuery,
} from '../common/pagination/cursor';
import { dateOnly, formatDateOnly, tashkentDate } from '../common/time/tashkent';
import { Party } from './ledger.service';

type Tx = Prisma.TransactionClient;
type D = Prisma.Decimal;

/**
 * Kontragent (mijoz, yetkazib beruvchi) kartochkasi uchun o'qish so'rovlari: muddati o'tgan qarz,
 * ledger lentasi, hujjatlar lentasi (FR-MIJ-02, -03, -09; FR-XAR-11). Faqat o'qiydi.
 */

/** GET /customers/{id}/ledger va /suppliers/{id}/ledger qatori (CounterpartyLedger). */
export interface CounterpartyLedgerEntry {
  id: string;
  documentId: string;
  documentType: DocumentType;
  documentNumber: string;
  documentStatus: DocumentStatus;
  kind: LedgerKind;
  currency: Currency;
  /** Ishorali: + qarz/avans oshdi, − kamaydi. */
  amount: string;
  dueDate: string | null;
  paidCurrency: Currency | null;
  paidAmount: string | null;
  conversionRate: string | null;
  createdAt: string;
}

/** GET /customers/{id}/timeline va /suppliers/{id}/timeline qatori: bitta hujjat va ta'siri. */
export interface TimelineItem {
  documentId: string;
  type: DocumentType;
  number: string;
  status: DocumentStatus;
  documentDate: string;
  currency: Currency;
  total: string;
  relatedDocId: string | null;
  reversalOfId: string | null;
  /** Qarz o'zgarishi valyuta bo'yicha (ishorali). */
  debtChange: { currency: Currency; amount: string }[];
  /** Avans o'zgarishi (mijozda). */
  advanceChange: { currency: Currency; amount: string }[];
  /** Kassa harakatlari (ishorali: + kirdi, − chiqdi). */
  payments: { method: PaymentMethod; currency: Currency; amount: string }[];
  note: string | null;
}

export interface OverdueView {
  amount: D;
  oldestDueDate: Date | null;
}

function partySql(party: Party, alias: string): Prisma.Sql {
  const col = Prisma.raw(`${alias}."${party.customerId ? 'customerId' : 'supplierId'}"`);
  return Prisma.sql`${col} = ${(party.customerId ?? party.supplierId) as string}::uuid`;
}

/** Bugungi Toshkent kuni (muddat shu kundan oldin bo'lsa — muddati o'tgan). */
export function businessToday(): Date {
  return dateOnly(tashkentDate());
}

/**
 * Muddati o'tgan qarz (FR-MIJ-02) mijozlar bo'yicha: ochiq qarz yozuvlarining taqsimlanmagan
 * qoldig'i, `dueDate < today`. Natija: mijoz id → valyuta → summa va eng eski muddat.
 */
export async function overdueByCustomer(
  tx: Tx,
  companyId: string,
  customerIds: string[],
  today: Date = businessToday(),
): Promise<Map<string, Map<Currency, OverdueView>>> {
  const out = new Map<string, Map<Currency, OverdueView>>();
  if (!customerIds.length) return out;
  const rows = await tx.$queryRaw<
    { customerId: string; currency: Currency; amount: D; oldest: Date | null }[]
  >`
    SELECT o."customerId", o.currency, SUM(o.remaining) AS amount, MIN(o."dueDate") AS oldest
    FROM (
      SELECT l."customerId", l.currency::text AS currency, l."dueDate",
             l.amount - COALESCE(SUM(a.amount), 0) AS remaining
      FROM "CounterpartyLedger" l
      LEFT JOIN "DebtAllocation" a ON a."debitEntryId" = l.id
      WHERE l."companyId" = ${companyId}::uuid AND l."customerId" = ANY(${customerIds}::uuid[])
        AND l.kind = 'DEBT'::"LedgerKind" AND l.amount > 0 AND l."dueDate" < ${today}
      GROUP BY l.id
      HAVING l.amount - COALESCE(SUM(a.amount), 0) > 0
    ) o
    GROUP BY o."customerId", o.currency`;
  for (const r of rows) {
    const m = out.get(r.customerId) ?? new Map<Currency, OverdueView>();
    m.set(r.currency, { amount: dec(r.amount), oldestDueDate: r.oldest });
    out.set(r.customerId, m);
  }
  return out;
}

/** Ledger lentasi: eng yangisi birinchi (UUIDv7 id — vaqt tartibi), kursor `id`. */
export async function ledgerPage(
  tx: Tx,
  companyId: string,
  party: Party,
  query: PageQuery,
): Promise<Page<CounterpartyLedgerEntry>> {
  const limit = query.limit ?? DEFAULT_LIMIT;
  const where: Prisma.CounterpartyLedgerWhereInput = {
    companyId,
    ...(party.customerId ? { customerId: party.customerId } : { supplierId: party.supplierId }),
  };
  if (query.cursor) where.id = { lt: decodeCursor(query.cursor, ['i']).i };
  const rows = await tx.counterpartyLedger.findMany({
    where,
    orderBy: { id: 'desc' },
    take: limit + 1,
    include: { document: { select: { type: true, number: true, status: true } } },
  });
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  return {
    items: page.map((e) => ({
      id: e.id,
      documentId: e.documentId,
      documentType: e.document.type,
      documentNumber: e.document.number,
      documentStatus: e.document.status,
      kind: e.kind,
      currency: e.currency,
      amount: formatMoney(e.amount),
      dueDate: e.dueDate ? formatDateOnly(e.dueDate) : null,
      paidCurrency: e.paidCurrency,
      paidAmount: formatMoney(e.paidAmount),
      conversionRate: formatUnit(e.conversionRate),
      createdAt: e.createdAt.toISOString(),
    })),
    nextCursor: hasMore && last ? encodeCursor({ i: last.id }) : null,
  };
}

/**
 * Hujjatlar lentasi (FR-MIJ-09, FR-XAR-11): kontragentning barcha hujjatlari (savdo, to'lov,
 * qaytarish, almashtirish, tuzatish, kirim, bekor qilish) sana bo'yicha, eng yangisi birinchi;
 * har birida qarz/avans va kassa ta'siri.
 */
export async function timelinePage(
  tx: Tx,
  companyId: string,
  party: Party,
  query: PageQuery,
): Promise<Page<TimelineItem>> {
  const limit = query.limit ?? DEFAULT_LIMIT;
  const and: Prisma.DocumentWhereInput[] = [
    { companyId },
    party.customerId ? { customerId: party.customerId } : { supplierId: party.supplierId },
  ];
  if (query.cursor) {
    const c = decodeCursor(query.cursor, ['d', 'i']);
    const d = new Date(c.d);
    and.push({ OR: [{ documentDate: { lt: d } }, { documentDate: d, id: { lt: c.i } }] });
  }
  const rows = await tx.document.findMany({
    where: { AND: and },
    orderBy: [{ documentDate: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    include: {
      payments: { orderBy: { id: 'asc' } },
      ledger: {
        where: party.customerId
          ? { customerId: party.customerId }
          : { supplierId: party.supplierId },
      },
    },
  });
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  const sums = (kind: LedgerKind, entries: (typeof rows)[number]['ledger']) => {
    const m = new Map<Currency, D>();
    for (const e of entries) {
      if (e.kind !== kind) continue;
      m.set(e.currency, (m.get(e.currency) ?? dec(0)).add(e.amount));
    }
    return [...m.entries()]
      .filter(([, v]) => !v.isZero())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, v]) => ({ currency, amount: formatMoney(v) }));
  };
  return {
    items: page.map((d) => ({
      documentId: d.id,
      type: d.type,
      number: d.number,
      status: d.status,
      documentDate: d.documentDate.toISOString(),
      currency: d.currency,
      total: formatMoney(d.total),
      relatedDocId: d.relatedDocId,
      reversalOfId: d.reversalOfId,
      debtChange: sums(LedgerKind.DEBT, d.ledger),
      advanceChange: sums(LedgerKind.ADVANCE, d.ledger),
      payments: d.payments.map((p) => ({
        method: p.method,
        currency: p.currency,
        amount: formatMoney(p.amount),
      })),
      note: d.note,
    })),
    nextCursor:
      hasMore && last ? encodeCursor({ d: last.documentDate.toISOString(), i: last.id }) : null,
  };
}

/** Hujjat turlari bo'yicha tasdiqlangan summalar (kartochka jami ko'rsatkichlari uchun). */
export async function postedTotals(
  tx: Tx,
  companyId: string,
  party: Party,
  types: DocumentType[],
): Promise<{ type: DocumentType; currency: Currency; total: D; costTotal: D }[]> {
  const rows = await tx.$queryRaw<
    { type: DocumentType; currency: Currency; total: D; costTotal: D }[]
  >`
    SELECT d.type::text AS type, d.currency::text AS currency,
           SUM(d.total) AS total, SUM(d."costTotal") AS "costTotal"
    FROM "Document" d
    WHERE d."companyId" = ${companyId}::uuid AND ${partySql(party, 'd')}
      AND d.status = 'POSTED'::"DocumentStatus" AND d.type::text = ANY(${types}::text[])
    GROUP BY d.type, d.currency`;
  return rows.map((r) => ({ ...r, total: dec(r.total), costTotal: dec(r.costTotal) }));
}
