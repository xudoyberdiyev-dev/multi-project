import { Injectable } from '@nestjs/common';
import { Currency, DocumentStatus, DocumentType, LineMode, Prisma } from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { validationError } from '../common/errors/api-errors';
import { BusinessError } from '../common/errors/business-error';
import { IdempotencyRequest } from '../common/idempotency/idempotency-key.decorator';
import { uuidv7 } from '../common/ids/uuid7';
import { dec, roundMoney } from '../common/money/convert';
import { DocumentView } from '../documents/document.mapper';
import { DocumentsService } from '../documents/documents.service';
import { LedgerService } from '../documents/ledger.service';
import { BatchFilter, MovementRef, Shortages, StockService } from '../stock/stock.service';
import { PurchaseReturnInput } from './warehouse.dto';
import {
  loadActiveLocation,
  loadProducts,
  requireProduct,
  resolveStockLine,
} from './warehouse.helpers';

type Tx = Prisma.TransactionClient;
type D = Prisma.Decimal;

interface Take {
  batchId: string;
  quantity: number;
  currency: Currency;
  /** FULL_PACK: qadoq xarid narxi; aks holda juft/dona tannarxi (partiya valyutasida). */
  price: D;
}

/**
 * Yetkazib beruvchiga qaytarish (FR-XAR-09): partiya xarid narxida, qoldiq va bizning qarzimiz
 * kamayadi. Hujjat valyutasi — partiyalar valyutasi (aralash bo'lsa 400: kirim bo'yicha alohida
 * qaytaring). Qarzdan ortig'i — yetkazib beruvchi pulni qaytaradi (`payments`), aks holda
 * 409 OVERPAYMENT (yetkazib beruvchida avans yo'q, FR-XAR-08).
 */
@Injectable()
export class PurchaseReturnsService {
  constructor(
    private readonly documents: DocumentsService,
    private readonly ledger: LedgerService,
    private readonly stock: StockService,
  ) {}

  create(
    user: AuthUser,
    input: PurchaseReturnInput,
    idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.documents.post(user, idem, (tx) => this.post(tx, user, input));
  }

  private async post(tx: Tx, user: AuthUser, input: PurchaseReturnInput): Promise<string> {
    const cid = user.companyId;
    const supplier = await tx.supplier.findFirst({
      where: { id: input.supplierId, companyId: cid },
      select: { id: true },
    });
    if (!supplier) throw validationError('supplierId', 'supplier not found');
    const location = await loadActiveLocation(tx, cid, input.locationId, 'locationId');
    if (input.relatedDocId) {
      const related = await tx.document.findFirst({
        where: { id: input.relatedDocId, companyId: cid },
        select: { type: true, status: true, supplierId: true },
      });
      if (
        !related ||
        related.type !== DocumentType.PURCHASE ||
        related.supplierId !== supplier.id
      ) {
        throw validationError('relatedDocId', 'purchase of this supplier not found');
      }
      if (related.status !== DocumentStatus.POSTED) {
        throw new BusinessError('ALREADY_CANCELLED', 'The purchase is cancelled');
      }
    }
    // Shu yetkazib beruvchi (yoki shu kirim) partiyalari va ularning kirim hujjatlari.
    const batches = await tx.batch.findMany({
      where: {
        companyId: cid,
        sourceLine: {
          document: {
            type: DocumentType.PURCHASE,
            status: DocumentStatus.POSTED,
            supplierId: supplier.id,
            ...(input.relatedDocId ? { id: input.relatedDocId } : {}),
          },
        },
      },
      select: { id: true, sourceLineId: true, sourceLine: { select: { documentId: true } } },
    });
    const batchDoc = new Map(batches.map((b) => [b.id, b.sourceLine.documentId] as const));
    const batchLine = new Map(batches.map((b) => [b.id, b.sourceLineId] as const));
    const filter: BatchFilter = { batchIds: batches.map((b) => b.id) };

    const products = await loadProducts(
      tx,
      cid,
      input.lines.map((l) => l.productId),
    );
    const lines = input.lines.map((line, i) => ({
      input: line,
      ...resolveStockLine(
        line,
        i,
        requireProduct(products, line.productId, `lines.${i}.productId`),
      ),
    }));

    const now = new Date();
    const rate = await this.documents.rateFor(tx, now);
    const doc = await this.documents.createHeader(tx, user, {
      type: DocumentType.PURCHASE_RETURN,
      documentDate: now,
      currency: Currency.UZS,
      rate,
      locationId: location.id,
      supplierId: supplier.id,
      relatedDocId: input.relatedDocId ?? null,
      note: input.note,
    });

    const shortages = new Shortages();
    const currencies = new Set<Currency>();
    const written: { lineId: string; takes: Take[]; quantity: number }[] = [];
    for (const [i, line] of lines.entries()) {
      const lineId = uuidv7();
      await tx.documentLine.create({
        data: {
          id: lineId,
          companyId: cid,
          documentId: doc.id,
          productId: line.input.productId,
          mode: line.mode,
          size: line.size,
          quantity: line.input.quantity,
          listPrice: 0,
          unitPrice: 0,
          amount: 0,
        },
      });
      const ref: MovementRef = {
        companyId: cid,
        documentId: doc.id,
        lineId,
        locationId: location.id,
        productId: line.input.productId,
      };
      const taken = await this.take(tx, ref, line.mode, line.size, line.input.quantity, filter);
      if (!taken.ok) {
        shortages.add({
          lineIndex: i,
          productId: line.input.productId,
          size: line.size,
          requested: line.input.quantity,
          available: taken.available,
        });
        continue;
      }
      taken.takes.forEach((t) => currencies.add(t.currency));
      written.push({ lineId, takes: taken.takes, quantity: line.input.quantity });
    }
    shortages.throwIfAny();
    if (currencies.size > 1) {
      throw validationError(
        'lines',
        'goods come from purchases in different currencies; return them per purchase (relatedDocId)',
      );
    }
    const currency = [...currencies][0] ?? Currency.UZS;

    let total = dec(0);
    const preferred = new Set<string>();
    for (const w of written) {
      const amount = roundMoney(w.takes.reduce((s, t) => s.add(t.price.mul(t.quantity)), dec(0)));
      total = total.add(amount);
      w.takes.forEach((t) => preferred.add(batchDoc.get(t.batchId) as string));
      const sources = new Set(w.takes.map((t) => batchLine.get(t.batchId)));
      await tx.documentLine.update({
        where: { id: w.lineId },
        data: {
          listPrice: roundMoney(amount.div(w.quantity)),
          unitPrice: roundMoney(amount.div(w.quantity)),
          amount,
          costAmount: amount,
          sourceLineId: sources.size === 1 ? ([...sources][0] as string) : null,
        },
      });
    }

    const payments = input.payments ?? [];
    let refund = dec(0);
    payments.forEach((p, i) => {
      if (p.currency !== currency) {
        throw validationError(
          `payments.${i}.currency`,
          `refunds are in the goods currency ${currency}`,
        );
      }
      const amount = dec(p.amount);
      if (amount.lte(0)) throw validationError(`payments.${i}.amount`, 'amount must be positive');
      refund = refund.add(amount);
    });
    if (refund.gt(total)) {
      throw new BusinessError(
        'PAYMENT_MISMATCH',
        `Refund ${refund.toFixed(2)} exceeds the return value ${total.toFixed(2)} ${currency}`,
      );
    }
    await tx.document.update({
      where: { id: doc.id },
      data: { currency, subtotal: total, total, costTotal: total },
    });
    await this.documents.writePayments(tx, cid, doc.id, payments, 1);
    const credit = total.sub(refund);
    if (credit.gt(0)) {
      await this.ledger.credit(tx, cid, doc.id, { supplierId: supplier.id }, currency, credit, {
        preferDocumentIds: [...preferred],
      });
    }
    await this.documents.logPost(tx, user, { ...doc, type: DocumentType.PURCHASE_RETURN }, input);
    return doc.id;
  }

  private async take(
    tx: Tx,
    ref: MovementRef,
    mode: LineMode,
    size: string,
    quantity: number,
    filter: BatchFilter,
  ): Promise<{ ok: boolean; available: number; takes: Take[] }> {
    if (mode === LineMode.FULL_PACK) {
      const r = await this.stock.takeFullPacks(tx, ref, quantity, filter);
      return {
        ...r,
        takes: r.takes.map((t) => ({ ...t, price: t.packCost })),
      };
    }
    const r =
      mode === LineMode.UNIT
        ? await this.stock.takeUnits(tx, ref, size, quantity, filter)
        : await this.stock.takePieces(tx, ref, size, quantity, filter);
    return {
      ok: r.ok,
      available: r.available,
      takes: r.takes.map((t) => ({
        batchId: t.batchId,
        quantity: t.quantity,
        currency: t.currency,
        price: t.unitCost,
      })),
    };
  }
}
