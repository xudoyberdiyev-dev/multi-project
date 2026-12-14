import { Injectable } from '@nestjs/common';
import { Currency, LedgerKind, Prisma } from '@prisma/client';
import { BusinessError } from '../common/errors/business-error';
import { uuidv7 } from '../common/ids/uuid7';
import { dec, roundMoney } from '../common/money/convert';

type Tx = Prisma.TransactionClient;
type D = Prisma.Decimal;

/** Kontragent: mijoz yoki yetkazib beruvchi (ledger yozuvida aynan bittasi). */
export type Party =
  { customerId: string; supplierId?: undefined } | { supplierId: string; customerId?: undefined };

export interface PartyBalance {
  debt: D;
  /** Yetkazib beruvchida har doim 0 (avans yo'q, FR-XAR-08). */
  advance: D;
}

/** Ochiq qarz yozuvi (DEBT, musbat) va uning taqsimlanmagan qoldig'i. */
export interface OpenDebit {
  id: string;
  documentId: string;
  remaining: D;
  dueDate: Date | null;
}

/** Boshqa valyutada to'lov (FR-MIJ-05): to'langan valyuta, summa va kurs. */
export interface Conversion {
  paidCurrency: Currency;
  paidAmount: D;
  rate: D;
}

export interface CreditResult {
  debtPaid: D;
  advanceAdded: D;
}

export interface ChargeResult {
  advanceUsed: D;
  debtAdded: D;
}

/** Qarz qismining muddati: summa va muddat (null — muddatsiz). */
export interface DuePart {
  amount: D;
  dueDate: Date | null;
}

/**
 * Qarz va avans hisobi (ADR-011, FR-MIJ-03..08, FR-XAR-07..09) — `CounterpartyLedger`,
 * `DebtAllocation` va balans keshlari (`CustomerBalance`, `SupplierBalance`) ning YAGONA yozuvchisi
 * (savdo yaratish Sprint 3 dagi `DocumentsService.addCustomerLedger` orqali — u ham balansni shu
 * tartibda qulflaydi).
 *
 * Qoidalar:
 *  - DEBT yozuvi musbat bo'lsa — qarz (debit): nasiya savdo, kirim, musbat tuzatish, bekor qilingan
 *    to'lovning qayta ochilgan qarzi. Manfiy bo'lsa — kredit: to'lov, qaytarish, manfiy tuzatish,
 *    bekor qilingan qarz. Har kredit eng eski ochiq qarzlarga taqsimlanadi (`DebtAllocation`).
 *  - Invariant: valyuta bo'yicha ochiq qarzlar qoldig'i yig'indisi = balans qarzi; mijozda qarz va
 *    avans bir vaqtda musbat bo'lmaydi (kredit avval qarzni yopadi, qarz avval avansni ishlatadi).
 *  - Har amal oldidan balans qatori `FOR UPDATE` bilan qulflanadi — parallel to'lovlar bitta qarzni
 *    ikki marta yopa olmaydi, bitta avans ikki marta ishlatilmaydi.
 */
@Injectable()
export class LedgerService {
  /** Balans qatorini (yo'q bo'lsa yaratib) qulflaydi va qaytaradi. */
  async lockBalance(
    tx: Tx,
    companyId: string,
    party: Party,
    currency: Currency,
  ): Promise<PartyBalance> {
    if (party.customerId) {
      await tx.$executeRaw`
        INSERT INTO "CustomerBalance" ("customerId", currency, "companyId", debt, advance)
        VALUES (${party.customerId}::uuid, ${currency}::"Currency", ${companyId}::uuid, 0, 0)
        ON CONFLICT ("customerId", currency) DO NOTHING`;
      const rows = await tx.$queryRaw<{ debt: D; advance: D }[]>`
        SELECT debt, advance FROM "CustomerBalance"
        WHERE "customerId" = ${party.customerId}::uuid AND currency = ${currency}::"Currency"
        FOR UPDATE`;
      return { debt: dec(rows[0].debt), advance: dec(rows[0].advance) };
    }
    const supplierId = party.supplierId as string;
    await tx.$executeRaw`
      INSERT INTO "SupplierBalance" ("supplierId", currency, "companyId", debt)
      VALUES (${supplierId}::uuid, ${currency}::"Currency", ${companyId}::uuid, 0)
      ON CONFLICT ("supplierId", currency) DO NOTHING`;
    const rows = await tx.$queryRaw<{ debt: D }[]>`
      SELECT debt FROM "SupplierBalance"
      WHERE "supplierId" = ${supplierId}::uuid AND currency = ${currency}::"Currency"
      FOR UPDATE`;
    return { debt: dec(rows[0].debt), advance: dec(0) };
  }

  /** Ochiq qarzlar (eng eskisi birinchi — UUIDv7 id vaqt tartibida). */
  async openDebits(
    tx: Tx,
    companyId: string,
    party: Party,
    currency: Currency,
  ): Promise<OpenDebit[]> {
    const partyFilter = party.customerId
      ? Prisma.sql`l."customerId" = ${party.customerId}::uuid`
      : Prisma.sql`l."supplierId" = ${party.supplierId as string}::uuid`;
    const rows = await tx.$queryRaw<
      { id: string; documentId: string; remaining: D; dueDate: Date | null }[]
    >`
      SELECT l.id, l."documentId", l.amount - COALESCE(SUM(a.amount), 0) AS remaining, l."dueDate"
      FROM "CounterpartyLedger" l
      LEFT JOIN "DebtAllocation" a ON a."debitEntryId" = l.id
      WHERE l."companyId" = ${companyId}::uuid AND ${partyFilter}
        AND l.currency = ${currency}::"Currency" AND l.kind = 'DEBT'::"LedgerKind" AND l.amount > 0
      GROUP BY l.id
      HAVING l.amount - COALESCE(SUM(a.amount), 0) > 0
      ORDER BY l.id ASC`;
    return rows.map((r) => ({ ...r, remaining: dec(r.remaining) }));
  }

  /** Ledger yozuvi va balans keshi (balans avval `lockBalance` bilan qulflangan). */
  async addEntry(
    tx: Tx,
    companyId: string,
    documentId: string,
    party: Party,
    kind: LedgerKind,
    currency: Currency,
    amount: D,
    extra: {
      dueDate?: Date | null;
      conversion?: { paidCurrency: Currency; paidAmount: D; rate: D } | null;
    } = {},
  ): Promise<string | null> {
    if (amount.isZero()) return null;
    const id = uuidv7();
    await tx.counterpartyLedger.create({
      data: {
        id,
        companyId,
        documentId,
        customerId: party.customerId ?? null,
        supplierId: party.supplierId ?? null,
        kind,
        currency,
        amount,
        dueDate: extra.dueDate ?? null,
        paidCurrency: extra.conversion?.paidCurrency ?? null,
        paidAmount: extra.conversion?.paidAmount ?? null,
        conversionRate: extra.conversion?.rate ?? null,
      },
    });
    if (party.customerId) {
      const field = kind === LedgerKind.DEBT ? 'debt' : 'advance';
      await tx.customerBalance.update({
        where: { customerId_currency: { customerId: party.customerId, currency } },
        data: { [field]: { increment: amount } },
      });
    } else {
      if (kind !== LedgerKind.DEBT) throw new Error('Suppliers have no advance');
      await tx.supplierBalance.update({
        where: { supplierId_currency: { supplierId: party.supplierId as string, currency } },
        data: { debt: { increment: amount } },
      });
    }
    return id;
  }

  /**
   * Kredit (to'lov, qaytarish, manfiy tuzatish, qarzni bekor qilish): avval qarz eng eski ochiq
   * qarzlardan boshlab kamayadi (`preferDocumentIds` qarzlari birinchi), ortig'i — mijoz avansi
   * (FR-MIJ-06). Yetkazib beruvchida avans yo'q: ortiqcha → 409 OVERPAYMENT (FR-XAR-08).
   */
  async credit(
    tx: Tx,
    companyId: string,
    documentId: string,
    party: Party,
    currency: Currency,
    amount: D,
    opts: { preferDocumentIds?: string[]; conversion?: Conversion } = {},
  ): Promise<CreditResult> {
    if (amount.lt(0)) throw new Error('credit amount must not be negative');
    const balance = await this.lockBalance(tx, companyId, party, currency);
    const debtPaid = Prisma.Decimal.min(amount, balance.debt);
    const toAdvance = amount.sub(debtPaid);
    if (toAdvance.gt(0) && party.supplierId) {
      throw new BusinessError(
        'OVERPAYMENT',
        `Amount ${amount.toFixed(2)} ${currency} exceeds our debt ${balance.debt.toFixed(2)} ${currency}`,
        [{ currency, debt: balance.debt.toFixed(2), amount: amount.toFixed(2) }],
      );
    }
    const conv = splitConversion(opts.conversion, amount, debtPaid);
    if (debtPaid.gt(0)) {
      const creditId = await this.addEntry(
        tx,
        companyId,
        documentId,
        party,
        LedgerKind.DEBT,
        currency,
        debtPaid.negated(),
        { conversion: conv.debt },
      );
      await this.allocate(
        tx,
        companyId,
        party,
        currency,
        creditId as string,
        debtPaid,
        opts.preferDocumentIds ?? [],
      );
    }
    await this.addEntry(tx, companyId, documentId, party, LedgerKind.ADVANCE, currency, toAdvance, {
      conversion: conv.advance,
    });
    return { debtPaid, advanceAdded: toAdvance };
  }

  /**
   * Qarzni oshirish (musbat tuzatish, bekor qilingan kredit): mijozda avval avans ishlatiladi
   * (`useAdvance`), qolgani yangi qarz yozuvi(lar)i. `dueParts` — qarz qismlarining muddatlari
   * tartib bilan (ortig'i `dueDate` bilan).
   */
  async charge(
    tx: Tx,
    companyId: string,
    documentId: string,
    party: Party,
    currency: Currency,
    amount: D,
    opts: { dueDate?: Date | null; dueParts?: DuePart[] } = {},
  ): Promise<ChargeResult> {
    if (amount.lt(0)) throw new Error('charge amount must not be negative');
    const balance = await this.lockBalance(tx, companyId, party, currency);
    const advanceUsed = party.customerId ? Prisma.Decimal.min(amount, balance.advance) : dec(0);
    await this.addEntry(
      tx,
      companyId,
      documentId,
      party,
      LedgerKind.ADVANCE,
      currency,
      advanceUsed.negated(),
    );
    let left = amount.sub(advanceUsed);
    const debtAdded = left;
    for (const part of opts.dueParts ?? []) {
      if (left.lte(0)) break;
      const n = Prisma.Decimal.min(left, part.amount);
      await this.addEntry(tx, companyId, documentId, party, LedgerKind.DEBT, currency, n, {
        dueDate: part.dueDate,
      });
      left = left.sub(n);
    }
    await this.addEntry(tx, companyId, documentId, party, LedgerKind.DEBT, currency, left, {
      dueDate: opts.dueDate ?? null,
    });
    return { advanceUsed, debtAdded };
  }

  /**
   * Hujjat bekor qilinganda uning qarz/avans ta'sirini teskari qiladi (FR-MIJ-08, FR-SAV-13,
   * FR-XAR-10). Har kontragent va valyuta bo'yicha sof ta'sir N = Σ DEBT − Σ ADVANCE:
   *  - N > 0 (asl hujjat qarz oshirgan) → kredit N, avval asl hujjatning o'z qarzi yopiladi;
   *    qarz allaqachon to'langan bo'lsa, to'langan qism boshqa qarzlarga, ortig'i avansga o'tadi
   *    (yetkazib beruvchida — 409 OVERPAYMENT);
   *  - N < 0 (asl hujjat kredit bo'lgan) → qarz |N|: avval avans kamayadi, qolgani qarz bo'lib
   *    qaytadi, asl kredit yopgan qarzlarning muddatlari bilan.
   */
  async reverseDocument(
    tx: Tx,
    companyId: string,
    originalId: string,
    reversalId: string,
  ): Promise<void> {
    const entries = await tx.counterpartyLedger.findMany({
      where: { companyId, documentId: originalId },
      orderBy: { id: 'asc' },
    });
    const groups = new Map<
      string,
      { party: Party; currency: Currency; net: D; creditIds: string[] }
    >();
    for (const e of entries) {
      const party: Party = e.customerId
        ? { customerId: e.customerId }
        : { supplierId: e.supplierId as string };
      const key = `${e.customerId ?? ''}|${e.supplierId ?? ''}|${e.currency}`;
      const g = groups.get(key) ?? { party, currency: e.currency, net: dec(0), creditIds: [] };
      g.net = e.kind === LedgerKind.DEBT ? g.net.add(e.amount) : g.net.sub(e.amount);
      if (e.kind === LedgerKind.DEBT && e.amount.lt(0)) g.creditIds.push(e.id);
      groups.set(key, g);
    }
    for (const g of groups.values()) {
      if (g.net.gt(0)) {
        await this.credit(tx, companyId, reversalId, g.party, g.currency, g.net, {
          preferDocumentIds: [originalId],
        });
      } else if (g.net.lt(0)) {
        const allocations = g.creditIds.length
          ? await tx.debtAllocation.findMany({
              where: { creditEntryId: { in: g.creditIds } },
              include: { debit: { select: { id: true, dueDate: true } } },
              orderBy: [{ debitEntryId: 'asc' }],
            })
          : [];
        await this.charge(tx, companyId, reversalId, g.party, g.currency, g.net.negated(), {
          dueParts: allocations.map((a) => ({ amount: dec(a.amount), dueDate: a.debit.dueDate })),
        });
      }
    }
  }

  /** Muddati o'tgan qarz (FR-MIJ-02): `today` dan oldingi muddatli ochiq qarzlar. */
  async overdue(
    tx: Tx,
    companyId: string,
    party: Party,
    currency: Currency,
    today: Date,
  ): Promise<{ amount: D; oldestDueDate: Date | null }> {
    const open = await this.openDebits(tx, companyId, party, currency);
    let amount = dec(0);
    let oldest: Date | null = null;
    for (const d of open) {
      if (!d.dueDate || d.dueDate >= today) continue;
      amount = amount.add(d.remaining);
      if (!oldest || d.dueDate < oldest) oldest = d.dueDate;
    }
    return { amount, oldestDueDate: oldest };
  }

  /** Kreditni ochiq qarzlarga taqsimlaydi: avval afzal hujjatlar, keyin eng eskisi. */
  private async allocate(
    tx: Tx,
    companyId: string,
    party: Party,
    currency: Currency,
    creditEntryId: string,
    amount: D,
    preferDocumentIds: string[],
  ): Promise<void> {
    const open = await this.openDebits(tx, companyId, party, currency);
    const prefer = new Set(preferDocumentIds);
    const ordered = [
      ...open.filter((d) => prefer.has(d.documentId)),
      ...open.filter((d) => !prefer.has(d.documentId)),
    ];
    const rows: { creditEntryId: string; companyId: string; debitEntryId: string; amount: D }[] =
      [];
    let left = amount;
    for (const d of ordered) {
      if (left.lte(0)) break;
      const n = Prisma.Decimal.min(left, d.remaining);
      rows.push({ creditEntryId, companyId, debitEntryId: d.id, amount: n });
      left = left.sub(n);
    }
    // Sprint 3 dan qolgan taqsimlanmagan kreditlar bo'lsa, ortig'i taqsimlanmay qoladi
    // (balans keshi baribir to'g'ri; muddati o'tgan qarz balans bilan cheklanadi).
    if (rows.length) await tx.debtAllocation.createMany({ data: rows });
  }
}

/** Konvertatsiya ma'lumotini qarz va avans qismlariga bo'ladi (yig'indi aynan to'langan summa). */
function splitConversion(
  conversion: Conversion | undefined,
  amount: D,
  debtPart: D,
): { debt: Conversion | null; advance: Conversion | null } {
  if (!conversion) return { debt: null, advance: null };
  if (debtPart.eq(amount)) return { debt: conversion, advance: null };
  if (debtPart.isZero()) return { debt: null, advance: conversion };
  const paidForDebt = roundMoney(conversion.paidAmount.mul(debtPart).div(amount));
  return {
    debt: { ...conversion, paidAmount: paidForDebt },
    advance: { ...conversion, paidAmount: conversion.paidAmount.sub(paidForDebt) },
  };
}
