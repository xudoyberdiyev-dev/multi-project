import { Injectable } from '@nestjs/common';
import {
  Currency,
  DocumentStatus,
  DocumentType,
  ExpenseKind,
  LedgerKind,
  PaymentMethod,
  Prisma,
  SaleKind,
  WriteOffReason,
} from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { AuthUser } from '../common/auth/auth-user';
import { notFound, validationError } from '../common/errors/api-errors';
import { BusinessError } from '../common/errors/business-error';
import { IdempotencyRequest } from '../common/idempotency/idempotency-key.decorator';
import { IdempotencyService } from '../common/idempotency/idempotency.service';
import { uuidv7 } from '../common/ids/uuid7';
import { DEFAULT_LIMIT, decodeCursor, encodeCursor, Page } from '../common/pagination/cursor';
import { tashkentDayEnd, tashkentDayStart, tashkentYear } from '../common/time/tashkent';
import { ExchangeRateService } from '../exchange-rates/exchange-rate.service';
import { PrismaService } from '../prisma/prisma.service';
import { StockService } from '../stock/stock.service';
import {
  documentInclude,
  DocumentSummary,
  DocumentView,
  toDocumentSummary,
  toDocumentView,
} from './document.mapper';
import { DocumentListQuery } from './documents.dto';
import { LedgerService } from './ledger.service';

type Tx = Prisma.TransactionClient;

/** Hujjat raqami prefikslari: `<PREFIX>-<yil>-<6 xonali>`, masalan KR-2026-000001. */
export const DOCUMENT_PREFIXES: Partial<Record<DocumentType, string>> = {
  PURCHASE: 'KR',
  TRANSFER: 'KC',
  PACK_OPEN: 'QO',
  SALE: 'SV',
  WRITE_OFF: 'BR',
  EXPENSE: 'XR',
  REVERSAL: 'BK',
  // Sprint 4
  SALE_RETURN: 'QT',
  EXCHANGE: 'AL',
  CUSTOMER_PAYMENT: 'MT',
  DEBT_ADJUSTMENT: 'QZ',
  SUPPLIER_PAYMENT: 'YT',
  PURCHASE_RETURN: 'YQ',
  // Sprint 5
  OPENING_BALANCE: 'BQ',
};

/** `POST /documents/{id}/cancel` bilan bekor qilinadigan turlar (OPENING_BALANCE — faqat import rollback). */
const CANCELLABLE: ReadonlySet<DocumentType> = new Set<DocumentType>([
  DocumentType.PURCHASE,
  DocumentType.PACK_OPEN,
  DocumentType.TRANSFER,
  DocumentType.WRITE_OFF,
  DocumentType.EXPENSE,
  DocumentType.SALE,
  DocumentType.SALE_RETURN,
  DocumentType.EXCHANGE,
  DocumentType.CUSTOMER_PAYMENT,
  DocumentType.DEBT_ADJUSTMENT,
  DocumentType.SUPPLIER_PAYMENT,
  DocumentType.PURCHASE_RETURN,
]);

/** Interaktiv tranzaksiya sozlamalari: qulf kutish uchun yetarli vaqt. */
export const DOCUMENT_TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 } as const;

export interface DocumentHeaderInput {
  type: DocumentType;
  documentDate: Date;
  currency: Currency;
  rate: Prisma.Decimal.Value;
  locationId?: string | null;
  toLocationId?: string | null;
  supplierId?: string | null;
  customerId?: string | null;
  saleKind?: SaleKind | null;
  subtotal?: Prisma.Decimal.Value;
  discountTotal?: Prisma.Decimal.Value;
  discountById?: string | null;
  total?: Prisma.Decimal.Value;
  costTotal?: Prisma.Decimal.Value;
  dueDate?: Date | null;
  expenseKind?: ExpenseKind | null;
  writeOffReason?: WriteOffReason | null;
  note?: string | null;
  relatedDocId?: string | null;
  reversalOfId?: string | null;
}

export interface PaymentInput {
  method: PaymentMethod;
  currency: Currency;
  amount: string;
}

/**
 * Hujjatlar: raqamlash, kurs, sarlavha, jurnal, bekor qilish (FR-TIZ-05, ADR-011).
 * Qoldiqqa tegishli hamma yozuv StockService orqali.
 */
@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly rates: ExchangeRateService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly ledger: LedgerService,
  ) {}

  /** Hujjat kunidagi USD kursi (yo'q bo'lsa 409 RATE_UNAVAILABLE). */
  rateFor(tx: Tx, at: Date): Promise<Prisma.Decimal> {
    return this.rates.rateFor(tx, at);
  }

  /**
   * Tur va yil bo'yicha keyingi raqam — tranzaksiya ichida atomar
   * (`INSERT ... ON CONFLICT DO UPDATE ... RETURNING`, qator qulflanadi).
   */
  async nextNumber(tx: Tx, companyId: string, type: DocumentType, at: Date): Promise<string> {
    const prefix = DOCUMENT_PREFIXES[type];
    if (!prefix) throw new Error(`No number prefix for document type ${type}`);
    const year = tashkentYear(at);
    const rows = await tx.$queryRaw<{ lastValue: number }[]>`
      INSERT INTO "DocumentSequence" ("companyId", type, year, "lastValue")
      VALUES (${companyId}::uuid, ${type}::"DocumentType", ${year}, 1)
      ON CONFLICT ("companyId", type, year)
      DO UPDATE SET "lastValue" = "DocumentSequence"."lastValue" + 1
      RETURNING "lastValue"`;
    return `${prefix}-${year}-${String(rows[0].lastValue).padStart(6, '0')}`;
  }

  /** Hujjat sarlavhasini yaratadi (raqam bilan). Qatorlar, harakatlar — chaqiruvchida. */
  async createHeader(
    tx: Tx,
    user: AuthUser,
    input: DocumentHeaderInput,
  ): Promise<{ id: string; number: string }> {
    const number = await this.nextNumber(tx, user.companyId, input.type, input.documentDate);
    const id = uuidv7();
    await tx.document.create({
      data: {
        id,
        companyId: user.companyId,
        type: input.type,
        number,
        documentDate: input.documentDate,
        locationId: input.locationId ?? null,
        toLocationId: input.toLocationId ?? null,
        supplierId: input.supplierId ?? null,
        customerId: input.customerId ?? null,
        saleKind: input.saleKind ?? null,
        currency: input.currency,
        rate: input.rate,
        subtotal: input.subtotal ?? 0,
        discountTotal: input.discountTotal ?? 0,
        discountById: input.discountById ?? null,
        total: input.total ?? 0,
        costTotal: input.costTotal ?? 0,
        dueDate: input.dueDate ?? null,
        expenseKind: input.expenseKind ?? null,
        writeOffReason: input.writeOffReason ?? null,
        note: input.note ?? null,
        relatedDocId: input.relatedDocId ?? null,
        reversalOfId: input.reversalOfId ?? null,
        createdById: user.userId,
      },
    });
    return { id, number };
  }

  /**
   * To'lovlar: kassadan chiqqan pul manfiy (`sign = -1`), kirgan musbat.
   * Hozircha faqat hujjat valyutasida.
   */
  async writePayments(
    tx: Tx,
    companyId: string,
    documentId: string,
    payments: PaymentInput[],
    sign: 1 | -1,
  ): Promise<void> {
    if (!payments.length) return;
    await tx.payment.createMany({
      data: payments.map((p) => ({
        id: uuidv7(),
        companyId,
        documentId,
        method: p.method,
        currency: p.currency,
        amount: new Prisma.Decimal(p.amount).mul(sign),
      })),
    });
  }

  /** Yetkazib beruvchiga qarz (+) yoki kamayishi (−): ledger yozuvi va balans keshi. */
  async addSupplierDebt(
    tx: Tx,
    companyId: string,
    documentId: string,
    supplierId: string,
    currency: Currency,
    amount: Prisma.Decimal,
  ): Promise<void> {
    if (amount.isZero()) return;
    await tx.counterpartyLedger.create({
      data: {
        id: uuidv7(),
        companyId,
        documentId,
        supplierId,
        kind: LedgerKind.DEBT,
        currency,
        amount,
      },
    });
    // Atomar upsert: parallel kirimlar bir xil balans qatorini yaratishga urinmaydi.
    await tx.$executeRaw`
      INSERT INTO "SupplierBalance" ("supplierId", currency, "companyId", debt)
      VALUES (${supplierId}::uuid, ${currency}::"Currency", ${companyId}::uuid, ${amount}::numeric)
      ON CONFLICT ("supplierId", currency)
      DO UPDATE SET debt = "SupplierBalance".debt + EXCLUDED.debt`;
  }

  /**
   * Mijoz balansi qatorini (yo'q bo'lsa yaratib) `FOR UPDATE` bilan qulflaydi va qaytaradi.
   * Mijoz qarzi/avansini o'zgartiruvchi har hujjat ledger yozishdan OLDIN shuni chaqiradi —
   * parallel savdolar bir avansni ikki marta ishlata olmaydi (FR-SAV-10, NFR-06).
   */
  async lockCustomerBalance(
    tx: Tx,
    companyId: string,
    customerId: string,
    currency: Currency,
  ): Promise<{ debt: Prisma.Decimal; advance: Prisma.Decimal }> {
    await tx.$executeRaw`
      INSERT INTO "CustomerBalance" ("customerId", currency, "companyId", debt, advance)
      VALUES (${customerId}::uuid, ${currency}::"Currency", ${companyId}::uuid, 0, 0)
      ON CONFLICT ("customerId", currency) DO NOTHING`;
    const rows = await tx.$queryRaw<{ debt: Prisma.Decimal; advance: Prisma.Decimal }[]>`
      SELECT debt, advance FROM "CustomerBalance"
      WHERE "customerId" = ${customerId}::uuid AND currency = ${currency}::"Currency"
      FOR UPDATE`;
    return rows[0];
  }

  /**
   * Mijoz qarzi yoki avansi harakati: ledger yozuvi (ishorali) va balans keshi.
   * Balans avval `lockCustomerBalance` bilan qulflangan bo'lishi kerak.
   */
  async addCustomerLedger(
    tx: Tx,
    companyId: string,
    documentId: string,
    customerId: string,
    kind: LedgerKind,
    currency: Currency,
    amount: Prisma.Decimal,
    dueDate: Date | null = null,
  ): Promise<void> {
    if (amount.isZero()) return;
    await tx.counterpartyLedger.create({
      data: {
        id: uuidv7(),
        companyId,
        documentId,
        customerId,
        kind,
        currency,
        amount,
        dueDate,
      },
    });
    const field = kind === LedgerKind.DEBT ? 'debt' : 'advance';
    await tx.customerBalance.update({
      where: { customerId_currency: { customerId, currency } },
      data: { [field]: { increment: amount } },
    });
  }

  async logPost(
    tx: Tx,
    user: AuthUser,
    doc: { id: string; number: string; type: DocumentType },
    payload: unknown,
  ): Promise<void> {
    await this.audit.log(
      {
        companyId: user.companyId,
        userId: user.userId,
        action: 'document.post',
        entityType: 'Document',
        entityId: doc.id,
        payload: { type: doc.type, number: doc.number, input: payload },
      },
      tx,
    );
  }

  /**
   * Hujjat yaratuvchi POST: Idempotency-Key bilan bir marta bajariladi, so'ng to'liq hujjat
   * (chaqiruvchining ruxsatlari bo'yicha) qaytariladi. Kalit yozuvi hujjat bilan bitta
   * tranzaksiyada saqlanadi (IdempotencyService).
   */
  post(
    user: AuthUser,
    idem: IdempotencyRequest,
    create: (tx: Tx) => Promise<string>,
  ): Promise<DocumentView> {
    return this.postWith(user, idem, create, (tx, id) => this.get(user, id, tx));
  }

  /** `post` ning umumiy shakli: javob ko'rinishini chaqiruvchi beradi (masalan, savdo). */
  postWith<T>(
    user: AuthUser,
    idem: IdempotencyRequest,
    create: (tx: Tx) => Promise<string>,
    view: (tx: Tx, id: string) => Promise<T>,
  ): Promise<T> {
    return this.idempotency.execute<T>(
      user,
      idem,
      (fn) => withDeadlockRetry(() => this.prisma.$transaction(fn, DOCUMENT_TX_OPTIONS)),
      async (tx) => {
        const documentId = await create(tx);
        return { documentId, body: await view(tx, documentId) };
      },
    );
  }

  async get(user: AuthUser, id: string, tx: Tx = this.prisma): Promise<DocumentView> {
    const row = await tx.document.findFirst({
      where: { id, companyId: user.companyId },
      include: documentInclude,
    });
    if (!row) throw notFound('Document not found');
    return toDocumentView(row, user.permissions.has('cost.view'));
  }

  /** Jurnal: eng yangisi birinchi (documentDate, id kamayish tartibida). */
  async list(user: AuthUser, query: DocumentListQuery): Promise<Page<DocumentSummary>> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const and: Prisma.DocumentWhereInput[] = [{ companyId: user.companyId }];
    if (query.type) and.push({ type: query.type });
    if (query.supplierId) and.push({ supplierId: query.supplierId });
    if (query.from) and.push({ documentDate: { gte: tashkentDayStart(query.from) } });
    if (query.to) and.push({ documentDate: { lt: tashkentDayEnd(query.to) } });
    if (query.cursor) {
      const c = decodeCursor(query.cursor, ['d', 'i']);
      const d = new Date(c.d);
      if (Number.isNaN(d.getTime())) throw validationError('cursor', 'invalid cursor');
      and.push({ OR: [{ documentDate: { lt: d } }, { documentDate: d, id: { lt: c.i } }] });
    }
    const rows = await this.prisma.document.findMany({
      where: { AND: and },
      orderBy: [{ documentDate: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    return {
      items: page.map(toDocumentSummary),
      nextCursor:
        hasMore && last ? encodeCursor({ d: last.documentDate.toISOString(), i: last.id }) : null,
    };
  }

  /**
   * Bekor qilish (FR-TIZ-05): asl hujjat o'chirilmaydi — REVERSAL hujjati teskari qoldiq
   * harakatlari, teskari to'lovlar va qarz yozuvlari bilan yaratiladi; asl hujjat CANCELLED.
   * Teskari hujjat summalari asl summalarning manfiysi.
   */
  async cancel(
    user: AuthUser,
    id: string,
    note: string,
    idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.post(user, idem, (tx) => this.cancelInTx(tx, user, id, note));
  }

  /**
   * Bekor qilishning o'zi (tranzaksiya ichida) — REVERSAL hujjati id'sini qaytaradi.
   * `allowOpening` — boshlang'ich qoldiq hujjatini faqat import rollback bekor qiladi (FR-TIZ-09).
   */
  async cancelInTx(
    tx: Tx,
    user: AuthUser,
    id: string,
    note: string,
    opts: { allowOpening?: boolean } = {},
  ): Promise<string> {
    const cid = user.companyId;
    // Bir vaqtda ikki bekor qilishni oldini olish uchun asl hujjat qulflanadi.
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Document" WHERE id = ${id}::uuid AND "companyId" = ${cid}::uuid FOR UPDATE`;
    if (!locked.length) throw notFound('Document not found');
    const original = await tx.document.findUniqueOrThrow({
      where: { id },
      include: {
        lines: { orderBy: { id: 'asc' } },
        payments: { orderBy: { id: 'asc' } },
      },
    });

    if (original.type === DocumentType.REVERSAL) {
      throw new BusinessError('ALREADY_CANCELLED', 'A reversal document cannot be cancelled');
    }
    if (original.status === DocumentStatus.CANCELLED) throw new BusinessError('ALREADY_CANCELLED');
    const openingAllowed = opts.allowOpening && original.type === DocumentType.OPENING_BALANCE;
    if (!CANCELLABLE.has(original.type) && !openingAllowed) {
      throw validationError('id', `Cancelling ${original.type} documents is not supported yet`);
    }
    await this.assertNoDependents(tx, cid, original);

    if (original.type === DocumentType.PURCHASE || original.type === DocumentType.OPENING_BALANCE) {
      const batches = await tx.batch.findMany({
        where: { companyId: cid, sourceLine: { documentId: id } },
        select: { id: true },
      });
      const used = await this.stock.hasForeignMovements(
        tx,
        cid,
        batches.map((b) => b.id),
        id,
      );
      if (used) throw new BusinessError('BATCH_HAS_SALES');
    }

    const now = new Date();
    const rate = await this.rateFor(tx, now);
    const neg = (v: Prisma.Decimal) => v.negated();
    const reversal = await this.createHeader(tx, user, {
      type: DocumentType.REVERSAL,
      documentDate: now,
      currency: original.currency,
      rate,
      locationId: original.locationId,
      toLocationId: original.toLocationId,
      supplierId: original.supplierId,
      customerId: original.customerId,
      saleKind: original.saleKind,
      subtotal: neg(original.subtotal),
      discountTotal: neg(original.discountTotal),
      total: neg(original.total),
      costTotal: neg(original.costTotal),
      expenseKind: original.expenseKind,
      writeOffReason: original.writeOffReason,
      note,
      relatedDocId: original.id,
      reversalOfId: original.id,
    });

    const lineMap = new Map<string, string>();
    const lineIndex = new Map<string, number>();
    const reversedLines = original.lines.map((l, i) => {
      const newId = uuidv7();
      lineMap.set(l.id, newId);
      lineIndex.set(l.id, i);
      return {
        id: newId,
        companyId: cid,
        documentId: reversal.id,
        productId: l.productId,
        mode: l.mode,
        lineGroup: l.lineGroup,
        size: l.size,
        quantity: -l.quantity,
        listPrice: l.listPrice,
        unitPrice: l.unitPrice,
        discountAmount: neg(l.discountAmount),
        amount: neg(l.amount),
        costAmount: neg(l.costAmount),
        sourceLineId: l.id,
        isIncoming: l.isIncoming,
      };
    });
    if (reversedLines.length) await tx.documentLine.createMany({ data: reversedLines });

    await this.stock.reverseDocumentMovements(tx, {
      companyId: cid,
      originalDocumentId: id,
      reversalDocumentId: reversal.id,
      lineMap,
      lineIndex,
    });

    if (original.payments.length) {
      await tx.payment.createMany({
        data: original.payments.map((p) => ({
          id: uuidv7(),
          companyId: cid,
          documentId: reversal.id,
          method: p.method,
          currency: p.currency,
          amount: neg(p.amount),
        })),
      });
    }
    await this.ledger.reverseDocument(tx, cid, id, reversal.id);

    await tx.document.update({ where: { id }, data: { status: DocumentStatus.CANCELLED } });
    await this.audit.log(
      {
        companyId: cid,
        userId: user.userId,
        action: 'document.cancel',
        entityType: 'Document',
        entityId: id,
        payload: {
          type: original.type,
          number: original.number,
          reversalId: reversal.id,
          reversalNumber: reversal.number,
          note,
        },
      },
      tx,
    );
    return reversal.id;
  }

  /**
   * Bog'liq hujjatlari bor hujjat bekor qilinmaydi (409 HAS_DEPENDENT_DOCUMENTS):
   *  - savdo — tasdiqlangan qaytarish yoki almashtirish bo'lsa (aks holda pul ikki marta qaytadi);
   *  - almashtirish — berilgan tovar keyin qaytarilgan bo'lsa;
   *  - qaytarish — unga bog'langan brak hujjati tasdiqlangan bo'lsa (FR-QAY-07).
   */
  private async assertNoDependents(
    tx: Tx,
    companyId: string,
    original: { id: string; type: DocumentType },
  ): Promise<void> {
    let dependents: { id: string; number: string; type: DocumentType }[] = [];
    if (original.type === DocumentType.SALE) {
      dependents = await tx.document.findMany({
        where: {
          companyId,
          relatedDocId: original.id,
          status: DocumentStatus.POSTED,
          type: { in: [DocumentType.SALE_RETURN, DocumentType.EXCHANGE] },
        },
        select: { id: true, number: true, type: true },
      });
    } else if (original.type === DocumentType.EXCHANGE) {
      dependents = await tx.document.findMany({
        where: {
          companyId,
          status: DocumentStatus.POSTED,
          type: { in: [DocumentType.SALE_RETURN, DocumentType.EXCHANGE] },
          lines: { some: { sourceLine: { documentId: original.id } } },
        },
        select: { id: true, number: true, type: true },
      });
    } else if (original.type === DocumentType.SALE_RETURN) {
      dependents = await tx.document.findMany({
        where: {
          companyId,
          relatedDocId: original.id,
          status: DocumentStatus.POSTED,
          type: DocumentType.WRITE_OFF,
        },
        select: { id: true, number: true, type: true },
      });
    }
    if (dependents.length) {
      throw new BusinessError(
        'HAS_DEPENDENT_DOCUMENTS',
        'Cancel the dependent documents first',
        dependents.map((d) => ({ documentId: d.id, number: d.number, type: d.type })),
      );
    }
  }
}

/**
 * Postgres deadlock (40P01) yoki yozish ziddiyatida (Prisma P2034) tranzaksiyani qayta
 * bajaradi (3 marta). Turli tartibda qulf oladigan parallel hujjatlar uchun zaxira.
 */
export async function withDeadlockRetry<T>(run: () => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await run();
    } catch (err) {
      if (i >= attempts || !isRetryableTxError(err)) throw err;
      await new Promise((r) => setTimeout(r, 20 * i + Math.floor(Math.random() * 30)));
    }
  }
}

function isRetryableTxError(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2034') return true;
    const meta = err.meta as { code?: unknown } | undefined;
    if (meta && (meta.code === '40P01' || meta.code === '40001')) return true;
  }
  const message = err instanceof Error ? err.message : '';
  return /deadlock detected|could not serialize access/i.test(message);
}
