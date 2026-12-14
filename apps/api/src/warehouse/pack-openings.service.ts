import { Injectable } from '@nestjs/common';
import { Currency, DocumentType, LineMode, Prisma, ProductUnitKind } from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { IdempotencyRequest } from '../common/idempotency/idempotency-key.decorator';
import { validationError } from '../common/errors/api-errors';
import { uuidv7 } from '../common/ids/uuid7';
import { DocumentView } from '../documents/document.mapper';
import { DocumentsService } from '../documents/documents.service';
import { Shortages, StockService } from '../stock/stock.service';
import { PackOpeningInput } from './warehouse.dto';
import { loadActiveLocation, LineTake, takesCost } from './warehouse.helpers';

type Tx = Prisma.TransactionClient;

/**
 * Qadoqni ochish (FR-OMB-05..09): `count` ta to'liq qadoq FIFO (eng eski partiya) bo'yicha
 * olinadi, har biri partiya tarkibi bilan alohida ochiq qadoq bo'ladi.
 * Hujjat valyutasi UZS; costTotal — ochilgan qadoqlar tannarxi (ma'lumot uchun).
 */
@Injectable()
export class PackOpeningsService {
  constructor(
    private readonly documents: DocumentsService,
    private readonly stock: StockService,
  ) {}

  create(user: AuthUser, input: PackOpeningInput, idem: IdempotencyRequest): Promise<DocumentView> {
    return this.documents.post(user, idem, (tx) => this.post(tx, user, input));
  }

  private async post(tx: Tx, user: AuthUser, input: PackOpeningInput): Promise<string> {
    const cid = user.companyId;
    await loadActiveLocation(tx, cid, input.locationId, 'locationId');
    const product = await tx.product.findFirst({ where: { id: input.productId, companyId: cid } });
    if (!product) throw validationError('productId', 'product not found');
    if (product.unitKind !== ProductUnitKind.PACKED) {
      throw validationError('productId', 'only PACKED products have packs to open');
    }

    const now = new Date();
    const rate = await this.documents.rateFor(tx, now);
    const doc = await this.documents.createHeader(tx, user, {
      type: DocumentType.PACK_OPEN,
      documentDate: now,
      currency: Currency.UZS,
      rate,
      locationId: input.locationId,
    });
    const lineId = uuidv7();
    await tx.documentLine.create({
      data: {
        id: lineId,
        companyId: cid,
        documentId: doc.id,
        productId: product.id,
        mode: LineMode.FULL_PACK,
        quantity: input.count,
        listPrice: 0,
        unitPrice: 0,
        amount: 0,
      },
    });
    const ref = {
      companyId: cid,
      documentId: doc.id,
      lineId,
      locationId: input.locationId,
      productId: product.id,
    };

    const taken = await this.stock.takeFullPacks(tx, ref, input.count);
    if (!taken.ok) {
      const shortages = new Shortages();
      shortages.add({
        lineIndex: 0,
        productId: product.id,
        size: '',
        requested: input.count,
        available: taken.available,
      });
      shortages.throwIfAny();
    }
    for (const t of taken.takes) {
      for (let k = 0; k < t.quantity; k++) {
        await this.stock.openPackFromBatch(tx, ref, t.batchId, now);
      }
    }

    const takes: LineTake[] = taken.takes.map((t) => ({
      batchId: t.batchId,
      quantity: t.quantity,
      currency: t.currency,
      cost: t.packCost,
    }));
    const cost = takesCost(takes, Currency.UZS, rate);
    await tx.documentLine.update({ where: { id: lineId }, data: { costAmount: cost } });
    await tx.document.update({ where: { id: doc.id }, data: { costTotal: cost } });
    await this.documents.logPost(tx, user, { ...doc, type: DocumentType.PACK_OPEN }, input);
    return doc.id;
  }
}
