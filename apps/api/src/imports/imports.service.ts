import { Injectable } from '@nestjs/common';
import {
  Currency,
  DocumentType,
  FileKind,
  ImportStatus,
  LineMode,
  OpenPackOrigin,
  Prisma,
  StockForm,
} from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { AuthUser } from '../common/auth/auth-user';
import { ApiError, notFound } from '../common/errors/api-errors';
import { BusinessError } from '../common/errors/business-error';
import { IdempotencyRequest } from '../common/idempotency/idempotency-key.decorator';
import { uuidv7 } from '../common/ids/uuid7';
import { convertAmount, dec, roundMoney, unitCostOf } from '../common/money/convert';
import {
  DEFAULT_LIMIT,
  decodeCursor,
  encodeCursor,
  Page,
  PageQuery,
} from '../common/pagination/cursor';
import { dateOnly } from '../common/time/tashkent';
import { DocumentsService } from '../documents/documents.service';
import { LedgerService } from '../documents/ledger.service';
import { FilesService } from '../files/files.service';
import { UploadedBinary } from '../files/uploaded-file';
import { PrismaService } from '../prisma/prisma.service';
import { MovementRef, StockService } from '../stock/stock.service';
import {
  buildTemplate,
  ImportIssue,
  MAX_IMPORT_BYTES,
  parseImportFile,
  SectionName,
} from './import-format';
import { ImportPlan, ImportSummary, PreviewRow, StockPlan, validateImport } from './import-plan';

type Tx = Prisma.TransactionClient;
type D = Prisma.Decimal;

export interface ImportJobView {
  id: string;
  status: ImportStatus;
  summary: ImportSummary | null;
  errors: ImportIssue[] | null;
  preview: PreviewRow[];
  openingDocumentId: string | null;
  sourceFileId: string;
  createdAt: string;
}

/** Javobda ko'rsatiladigan xatolar chegarasi (to'liq ro'yxat — jobda saqlanadi, 2000 tagacha). */
const STORED_ERRORS = 2000;

/**
 * Boshlang'ich qoldiq importi (FR-TIZ-09): shablon → yuklash → tekshirish (qator xatolari) →
 * ko'rib chiqish → bitta OPENING_BALANCE hujjati bilan qo'llash (bitta tranzaksiya) → to'liq
 * bekor qilish (teskari hujjat). Qo'llash va bekor qilish Idempotency-Key bilan.
 */
@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly documents: DocumentsService,
    private readonly ledger: LedgerService,
    private readonly stock: StockService,
    private readonly audit: AuditService,
  ) {}

  template(format: 'xlsx' | 'csv', section: SectionName): Promise<Buffer> {
    return buildTemplate(format, section);
  }

  async upload(user: AuthUser, file: UploadedBinary | undefined): Promise<ImportJobView> {
    if (!file || !file.buffer?.length) {
      throw new ApiError('VALIDATION', 'file is required', [
        { field: 'file', message: 'multipart field "file" is required' },
      ]);
    }
    if (file.size > MAX_IMPORT_BYTES) throw new BusinessError('FILE_TOO_LARGE');
    const parsed = await parseImportFile(file.buffer);
    const xlsx = file.buffer[0] === 0x50 && file.buffer[1] === 0x4b;
    const validated = await validateImport(this.prisma, user.companyId, parsed);
    const stored = await this.files.store(
      user.companyId,
      FileKind.IMPORT_SOURCE,
      file.buffer,
      xlsx ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv',
      xlsx ? 'xlsx' : 'csv',
    );
    const status = validated.errors.length ? ImportStatus.FAILED : ImportStatus.VALIDATED;
    const job = await this.prisma.$transaction(async (tx) => {
      const row = await tx.importJob.create({
        data: {
          id: uuidv7(),
          companyId: user.companyId,
          sourceFileId: stored.id,
          status,
          summary: toJson({ ...validated.summary, preview: validated.preview }),
          errors: toJson(validated.errors.slice(0, STORED_ERRORS)),
        },
      });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'import.upload',
          entityType: 'ImportJob',
          entityId: row.id,
          payload: {
            fileName: file.originalname,
            sizeBytes: file.size,
            status,
            rows: validated.summary.rows,
            errors: validated.errors.length,
          },
        },
        tx,
      );
      return row;
    });
    return toView(job);
  }

  async get(user: AuthUser, id: string, tx: Tx = this.prisma): Promise<ImportJobView> {
    const job = await tx.importJob.findFirst({ where: { id, companyId: user.companyId } });
    if (!job) throw notFound('Import job not found');
    return toView(job);
  }

  async list(user: AuthUser, query: PageQuery): Promise<Page<ImportJobView>> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const where: Prisma.ImportJobWhereInput = { companyId: user.companyId };
    if (query.cursor) where.id = { lt: decodeCursor(query.cursor, ['i']).i };
    const rows = await this.prisma.importJob.findMany({
      where,
      orderBy: { id: 'desc' },
      take: limit + 1,
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    return {
      items: page.map(toView),
      nextCursor: hasMore && last ? encodeCursor({ i: last.id }) : null,
    };
  }

  /** Qo'llash: fayl qayta o'qiladi va bazaga nisbatan qayta tekshiriladi (o'zgargan bo'lishi mumkin). */
  async apply(user: AuthUser, id: string, idem: IdempotencyRequest): Promise<ImportJobView> {
    const job = await this.prisma.importJob.findFirst({ where: { id, companyId: user.companyId } });
    if (!job) throw notFound('Import job not found');
    const source = await this.files.read(user.companyId, job.sourceFileId);
    const parsed = await parseImportFile(source.body);
    return this.documents.postWith(
      user,
      idem,
      async (tx) => {
        const locked = await this.lockJob(tx, user, id);
        if (locked.status === ImportStatus.APPLIED || locked.status === ImportStatus.ROLLED_BACK) {
          throw new BusinessError('IMPORT_ALREADY_APPLIED');
        }
        if (locked.status !== ImportStatus.VALIDATED) {
          throw new BusinessError('IMPORT_HAS_ERRORS', undefined, issues(locked.errors));
        }
        const validated = await validateImport(tx, user.companyId, parsed);
        if (validated.errors.length) {
          throw new BusinessError(
            'IMPORT_HAS_ERRORS',
            `${validated.errors.length} errors`,
            validated.errors.slice(0, 100).map((e) => ({ ...e })),
          );
        }
        const docId = await this.applyPlan(tx, user, validated.plan);
        await tx.importJob.update({
          where: { id },
          data: {
            status: ImportStatus.APPLIED,
            openingDocumentId: docId,
            summary: toJson({ ...validated.summary, preview: validated.preview }),
          },
        });
        await this.audit.log(
          {
            companyId: user.companyId,
            userId: user.userId,
            action: 'import.apply',
            entityType: 'ImportJob',
            entityId: id,
            payload: { openingDocumentId: docId, summary: validated.summary },
          },
          tx,
        );
        return docId;
      },
      (tx) => this.get(user, id, tx),
    );
  }

  /**
   * To'liq bekor qilish: boshlang'ich qoldiq hujjati teskari hujjat bilan bekor qilinadi (qoldiq,
   * qarz va avanslar qaytadi). Import qilingan partiyadan sotilgan bo'lsa — 409 BATCH_HAS_SALES.
   * Import yaratgan mijoz va yetkazib beruvchilar o'chirilmaydi (balansi 0 bo'lib qoladi).
   */
  async rollback(user: AuthUser, id: string, idem: IdempotencyRequest): Promise<ImportJobView> {
    return this.documents.postWith(
      user,
      idem,
      async (tx) => {
        const job = await this.lockJob(tx, user, id);
        if (job.status !== ImportStatus.APPLIED || !job.openingDocumentId) {
          throw new BusinessError('IMPORT_NOT_APPLIED');
        }
        const reversalId = await this.documents.cancelInTx(
          tx,
          user,
          job.openingDocumentId,
          'Import bekor qilindi',
          { allowOpening: true },
        );
        await tx.importJob.update({ where: { id }, data: { status: ImportStatus.ROLLED_BACK } });
        await this.audit.log(
          {
            companyId: user.companyId,
            userId: user.userId,
            action: 'import.rollback',
            entityType: 'ImportJob',
            entityId: id,
            payload: { openingDocumentId: job.openingDocumentId, reversalId },
          },
          tx,
        );
        return reversalId;
      },
      (tx) => this.get(user, id, tx),
    );
  }

  private async lockJob(
    tx: Tx,
    user: AuthUser,
    id: string,
  ): Promise<{ status: ImportStatus; openingDocumentId: string | null; errors: Prisma.JsonValue }> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "ImportJob"
      WHERE id = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
      FOR UPDATE`;
    if (!rows.length) throw notFound('Import job not found');
    return tx.importJob.findUniqueOrThrow({
      where: { id },
      select: { status: true, openingDocumentId: true, errors: true },
    });
  }

  /** Reja → OPENING_BALANCE hujjati (so'mda, bugungi kurs): qoldiq, mijoz va yetkazib beruvchi qarzi. */
  private async applyPlan(tx: Tx, user: AuthUser, plan: ImportPlan): Promise<string> {
    const cid = user.companyId;
    const now = new Date();
    const rate = await this.documents.rateFor(tx, now);
    const toUzs = (amount: D, currency: Currency) =>
      roundMoney(convertAmount(amount, currency, Currency.UZS, rate));
    const stockValue = plan.stock.reduce(
      (s, r) => s.add(toUzs(r.cost.mul(r.quantity), r.currency)),
      dec(0),
    );
    const doc = await this.documents.createHeader(tx, user, {
      type: DocumentType.OPENING_BALANCE,
      documentDate: now,
      currency: Currency.UZS,
      rate,
      subtotal: stockValue,
      total: stockValue,
      costTotal: stockValue,
      note: "Boshlang'ich qoldiq importi",
    });

    // Import qilingan tovar FIFO bo'yicha birinchi chiqadi: eng eski partiyadan ham oldin.
    const oldest = await tx.batch.aggregate({
      where: { companyId: cid },
      _min: { receivedAt: true },
    });
    const receivedAt = new Date(
      Math.min(oldest._min.receivedAt?.getTime() ?? now.getTime(), now.getTime()) - 1000,
    );

    const single = plan.stock.filter((s) => s.form !== StockForm.OPEN_PACK_UNIT);
    for (const s of single) await this.addStockRow(tx, cid, doc.id, s, rate, receivedAt, toUzs);

    // Ochiq qadoq juftlari: joy × tovar × valyuta × tannarx bo'yicha bitta partiya va ochiq qadoq.
    const groups = new Map<string, StockPlan[]>();
    for (const s of plan.stock.filter((x) => x.form === StockForm.OPEN_PACK_UNIT)) {
      const k = `${s.locationId}|${s.product.id}|${s.currency}|${s.cost.toFixed(4)}`;
      groups.set(k, [...(groups.get(k) ?? []), s]);
    }
    for (const rows of groups.values()) {
      await this.addOpenGroup(tx, cid, doc.id, rows, rate, receivedAt, toUzs);
    }

    // Kontragentlar: fayl ichida bir xil kalit — bitta yozuv.
    const created = new Map<string, string>();
    for (const c of plan.customers) {
      let customerId = c.existingId ?? created.get(c.key);
      if (!customerId) {
        customerId = uuidv7();
        await tx.customer.create({
          data: { id: customerId, companyId: cid, name: c.name, phone: c.phone, type: c.type },
        });
        created.set(c.key, customerId);
      }
      if (c.debt.gt(0)) {
        await this.ledger.charge(tx, cid, doc.id, { customerId }, c.currency, c.debt, {
          dueDate: c.dueDate ? dateOnly(c.dueDate) : null,
        });
      }
      if (c.advance.gt(0)) {
        await this.ledger.credit(tx, cid, doc.id, { customerId }, c.currency, c.advance);
      }
    }
    const createdSuppliers = new Map<string, string>();
    for (const s of plan.suppliers) {
      let supplierId = s.existingId ?? createdSuppliers.get(s.key);
      if (!supplierId) {
        supplierId = uuidv7();
        await tx.supplier.create({
          data: { id: supplierId, companyId: cid, name: s.name, phone: s.phone },
        });
        createdSuppliers.set(s.key, supplierId);
      }
      await this.ledger.charge(tx, cid, doc.id, { supplierId }, s.currency, s.debt);
    }

    await this.documents.logPost(
      tx,
      user,
      { ...doc, type: DocumentType.OPENING_BALANCE },
      {
        stockRows: plan.stock.length,
        customers: plan.customers.length,
        suppliers: plan.suppliers.length,
      },
    );
    return doc.id;
  }

  private async addStockRow(
    tx: Tx,
    cid: string,
    documentId: string,
    s: StockPlan,
    rate: D,
    receivedAt: Date,
    toUzs: (amount: D, currency: Currency) => D,
  ): Promise<void> {
    const lineId = uuidv7();
    const packed = s.form === StockForm.FULL_PACK;
    const items = s.product.packConfig?.items ?? [];
    const unitsPerPack = items.reduce((n, i) => n + i.quantity, 0);
    await tx.documentLine.create({
      data: {
        id: lineId,
        companyId: cid,
        documentId,
        productId: s.product.id,
        mode: packed ? LineMode.FULL_PACK : LineMode.PIECE,
        size: s.size,
        quantity: s.quantity,
        listPrice: toUzs(s.cost, s.currency),
        unitPrice: toUzs(s.cost, s.currency),
        amount: toUzs(s.cost.mul(s.quantity), s.currency),
        costAmount: toUzs(s.cost.mul(s.quantity), s.currency),
      },
    });
    const batchId = uuidv7();
    await tx.batch.create({
      data: {
        id: batchId,
        companyId: cid,
        productId: s.product.id,
        sourceLineId: lineId,
        currency: s.currency,
        rate,
        packCost: packed ? s.cost : null,
        unitsPerPack: packed ? unitsPerPack : null,
        unitCost: packed ? unitCostOf(s.cost, unitsPerPack) : s.cost,
        receivedAt,
        packItems: packed
          ? { create: items.map((i) => ({ companyId: cid, size: i.size, quantity: i.quantity })) }
          : undefined,
      },
    });
    const ref: MovementRef = {
      companyId: cid,
      documentId,
      lineId,
      locationId: s.locationId,
      productId: s.product.id,
    };
    if (packed) await this.stock.addFullPacks(tx, ref, batchId, s.quantity, s.cost);
    else await this.stock.addPieces(tx, ref, batchId, s.size, s.quantity, s.cost);
  }

  private async addOpenGroup(
    tx: Tx,
    cid: string,
    documentId: string,
    rows: StockPlan[],
    rate: D,
    receivedAt: Date,
    toUzs: (amount: D, currency: Currency) => D,
  ): Promise<void> {
    const first = rows[0];
    const items = first.product.packConfig?.items ?? [];
    const unitsPerPack = items.reduce((n, i) => n + i.quantity, 0);
    const quantity = rows.reduce((n, r) => n + r.quantity, 0);
    const lineId = uuidv7();
    await tx.documentLine.create({
      data: {
        id: lineId,
        companyId: cid,
        documentId,
        productId: first.product.id,
        mode: LineMode.UNIT,
        size: '',
        quantity,
        listPrice: toUzs(first.cost, first.currency),
        unitPrice: toUzs(first.cost, first.currency),
        amount: toUzs(first.cost.mul(quantity), first.currency),
        costAmount: toUzs(first.cost.mul(quantity), first.currency),
      },
    });
    const batchId = uuidv7();
    await tx.batch.create({
      data: {
        id: batchId,
        companyId: cid,
        productId: first.product.id,
        sourceLineId: lineId,
        currency: first.currency,
        rate,
        packCost: roundMoney(first.cost.mul(unitsPerPack)),
        unitsPerPack,
        unitCost: first.cost,
        receivedAt,
        packItems: {
          create: items.map((i) => ({ companyId: cid, size: i.size, quantity: i.quantity })),
        },
      },
    });
    const ref: MovementRef = {
      companyId: cid,
      documentId,
      lineId,
      locationId: first.locationId,
      productId: first.product.id,
    };
    for (const r of rows) {
      await this.stock.addUnits(
        tx,
        ref,
        batchId,
        r.size,
        r.quantity,
        r.cost,
        receivedAt,
        OpenPackOrigin.OPENING,
      );
    }
  }
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function issues(value: Prisma.JsonValue): Record<string, unknown>[] | undefined {
  return Array.isArray(value) ? (value.slice(0, 100) as Record<string, unknown>[]) : undefined;
}

function toView(job: {
  id: string;
  status: ImportStatus;
  summary: Prisma.JsonValue;
  errors: Prisma.JsonValue;
  openingDocumentId: string | null;
  sourceFileId: string;
  createdAt: Date;
}): ImportJobView {
  const raw = (job.summary ?? null) as (ImportSummary & { preview?: PreviewRow[] }) | null;
  const { preview, ...summary } = raw ?? { preview: [] };
  return {
    id: job.id,
    status: job.status,
    summary: raw ? (summary as ImportSummary) : null,
    errors: Array.isArray(job.errors) ? (job.errors as unknown as ImportIssue[]) : null,
    preview: preview ?? [],
    openingDocumentId: job.openingDocumentId,
    sourceFileId: job.sourceFileId,
    createdAt: job.createdAt.toISOString(),
  };
}
