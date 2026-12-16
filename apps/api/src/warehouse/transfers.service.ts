import { Injectable } from '@nestjs/common';
import { Currency, DocumentType, LineMode, LocationType, Prisma } from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { IdempotencyRequest } from '../common/idempotency/idempotency-key.decorator';
import { validationError } from '../common/errors/api-errors';
import { BusinessError } from '../common/errors/business-error';
import { uuidv7 } from '../common/ids/uuid7';
import { dec } from '../common/money/convert';
import { DocumentView } from '../documents/document.mapper';
import { DocumentsService } from '../documents/documents.service';
import { MovementRef, Shortages, StockService } from '../stock/stock.service';
import { TransferInput } from './warehouse.dto';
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
 * Ko'chirish (FR-OMB-10, FR-OMB-11): partiya va tannarx saqlanadi.
 * Ombor → do'kon: qadoqli tovar faqat FULL_PACK (aks holda 409 TRANSFER_FORM_INVALID).
 * UNIT juftlari manzilda shu partiyaning OPEN qadog'iga qo'shiladi, bo'lmasa yangisi ochiladi.
 */
@Injectable()
export class TransfersService {
  constructor(
    private readonly documents: DocumentsService,
    private readonly stock: StockService,
  ) {}

  create(user: AuthUser, input: TransferInput, idem: IdempotencyRequest): Promise<DocumentView> {
    return this.documents.post(user, idem, (tx) => this.post(tx, user, input));
  }

  private async post(tx: Tx, user: AuthUser, input: TransferInput): Promise<string> {
    const cid = user.companyId;
    if (input.locationId === input.toLocationId) {
      throw validationError('toLocationId', 'toLocationId must differ from locationId');
    }
    const from = await loadActiveLocation(tx, cid, input.locationId, 'locationId');
    const to = await loadActiveLocation(tx, cid, input.toLocationId, 'toLocationId');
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

    if (from.type === LocationType.WAREHOUSE && to.type === LocationType.STORE) {
      // FR-OMB-10: qadoqli tovar ombordan do'konga faqat to'liq qadoqda. Qadoqsiz (PIECE)
      // tovarning qadog'i yo'q — u PIECE qatori bilan ko'chadi.
      const bad = lines
        .map((l, lineIndex) => ({ lineIndex, mode: l.mode }))
        .filter((l) => l.mode === LineMode.UNIT);
      if (bad.length) {
        throw new BusinessError(
          'TRANSFER_FORM_INVALID',
          'Only FULL_PACK lines can be transferred from a warehouse to a store',
          bad,
        );
      }
    }

    const now = new Date();
    const rate = await this.documents.rateFor(tx, now);
    const doc = await this.documents.createHeader(tx, user, {
      type: DocumentType.TRANSFER,
      documentDate: now,
      currency: Currency.UZS,
      rate,
      locationId: from.id,
      toLocationId: to.id,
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
      const src: MovementRef = {
        companyId: cid,
        documentId: doc.id,
        lineId,
        locationId: from.id,
        productId: line.input.productId,
      };
      const taken = await takeForLine(
        tx,
        this.stock,
        src,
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
      const dst: MovementRef = { ...src, locationId: to.id };
      for (const t of taken.takes) {
        if (line.mode === LineMode.FULL_PACK) {
          await this.stock.addFullPacks(tx, dst, t.batchId, t.quantity, t.cost);
        } else if (line.mode === LineMode.UNIT) {
          await this.stock.addUnits(tx, dst, t.batchId, line.size, t.quantity, t.cost, now);
        } else {
          await this.stock.addPieces(tx, dst, t.batchId, line.size, t.quantity, t.cost);
        }
      }
      const cost = takesCost(taken.takes, Currency.UZS, rate);
      costTotal = costTotal.add(cost);
      await tx.documentLine.update({ where: { id: lineId }, data: { costAmount: cost } });
    }
    shortages.throwIfAny();

    await tx.document.update({ where: { id: doc.id }, data: { costTotal } });
    await this.documents.logPost(tx, user, { ...doc, type: DocumentType.TRANSFER }, input);
    return doc.id;
  }
}
