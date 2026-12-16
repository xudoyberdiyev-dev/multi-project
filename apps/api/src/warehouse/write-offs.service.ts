import { Injectable } from '@nestjs/common';
import { Currency, DocumentType, Prisma } from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { IdempotencyRequest } from '../common/idempotency/idempotency-key.decorator';
import { validationError } from '../common/errors/api-errors';
import { uuidv7 } from '../common/ids/uuid7';
import { dec } from '../common/money/convert';
import { DocumentView } from '../documents/document.mapper';
import { DocumentsService } from '../documents/documents.service';
import { Shortages, StockService } from '../stock/stock.service';
import { WriteOffInput } from './warehouse.dto';
import {
  loadActiveLocation,
  loadProducts,
  requireProduct,
  resolveStockLine,
  takeForLine,
  takesCost,
} from './warehouse.helpers';

type Tx = Prisma.TransactionClient;

/**
 * Brak / yo'qotish (FR-QAY-06): qoldiq FIFO bo'yicha kamayadi; qator costAmount va
 * hujjat costTotal — tannarx so'mda (hujjat kunidagi kurs, FR-HIS-04). total = 0.
 */
@Injectable()
export class WriteOffsService {
  constructor(
    private readonly documents: DocumentsService,
    private readonly stock: StockService,
  ) {}

  create(user: AuthUser, input: WriteOffInput, idem: IdempotencyRequest): Promise<DocumentView> {
    return this.documents.post(user, idem, (tx) => this.post(tx, user, input));
  }

  private async post(tx: Tx, user: AuthUser, input: WriteOffInput): Promise<string> {
    const cid = user.companyId;
    const location = await loadActiveLocation(tx, cid, input.locationId, 'locationId');
    if (input.relatedDocId) {
      const related = await tx.document.findFirst({
        where: { id: input.relatedDocId, companyId: cid },
        select: { id: true },
      });
      if (!related) throw validationError('relatedDocId', 'document not found');
    }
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
      type: DocumentType.WRITE_OFF,
      documentDate: now,
      currency: Currency.UZS,
      rate,
      locationId: location.id,
      writeOffReason: input.writeOffReason,
      relatedDocId: input.relatedDocId ?? null,
      note: input.note,
    });

    const shortages = new Shortages();
    let costTotal = dec(0);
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
      const taken = await takeForLine(
        tx,
        this.stock,
        {
          companyId: cid,
          documentId: doc.id,
          lineId,
          locationId: location.id,
          productId: line.input.productId,
        },
        line.mode,
        line.size,
        line.input.quantity,
      );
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
      const cost = takesCost(taken.takes, Currency.UZS, rate);
      costTotal = costTotal.add(cost);
      await tx.documentLine.update({ where: { id: lineId }, data: { costAmount: cost } });
    }
    shortages.throwIfAny();

    await tx.document.update({ where: { id: doc.id }, data: { costTotal } });
    await this.documents.logPost(tx, user, { ...doc, type: DocumentType.WRITE_OFF }, input);
    return doc.id;
  }
}
