import { Injectable } from '@nestjs/common';
import { DocumentType, LineMode, Prisma, ProductUnitKind } from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { IdempotencyRequest } from '../common/idempotency/idempotency-key.decorator';
import { validationError } from '../common/errors/api-errors';
import { uuidv7 } from '../common/ids/uuid7';
import { dec, roundMoney, unitCostOf } from '../common/money/convert';
import { DocumentView } from '../documents/document.mapper';
import { DocumentsService } from '../documents/documents.service';
import { StockService } from '../stock/stock.service';
import { PurchaseInput, PurchaseLineInput } from './warehouse.dto';
import {
  checkPayments,
  loadActiveLocation,
  loadProducts,
  ProductForDoc,
  parseDocumentDate,
  requireProduct,
} from './warehouse.helpers';

type Tx = Prisma.TransactionClient;

interface PlannedLine {
  input: PurchaseLineInput;
  product: ProductForDoc;
  mode: LineMode;
  size: string;
  amount: Prisma.Decimal;
  packCost: Prisma.Decimal | null;
  unitsPerPack: number | null;
  unitCost: Prisma.Decimal;
  packItems: { size: string; quantity: number }[];
}

/**
 * Kirim (FR-XAR-02..05): har qator — alohida partiya (FR-XAR-04); qadoq tarkibi partiyada
 * saqlanadi (FR-XAR-03); to'lanmagan qism — yetkazib beruvchiga qarzimiz (FR-XAR-05).
 */
@Injectable()
export class PurchasesService {
  constructor(
    private readonly documents: DocumentsService,
    private readonly stock: StockService,
  ) {}

  create(user: AuthUser, input: PurchaseInput, idem: IdempotencyRequest): Promise<DocumentView> {
    return this.documents.post(user, idem, (tx) => this.post(tx, user, input));
  }

  private async post(tx: Tx, user: AuthUser, input: PurchaseInput): Promise<string> {
    const cid = user.companyId;
    const documentDate = parseDocumentDate(input.documentDate);

    const supplier = await tx.supplier.findFirst({
      where: { id: input.supplierId, companyId: cid },
    });
    if (!supplier) throw validationError('supplierId', 'supplier not found');
    if (!supplier.isActive) throw validationError('supplierId', 'supplier is not active');
    await loadActiveLocation(tx, cid, input.locationId, 'locationId');

    const products = await loadProducts(
      tx,
      cid,
      input.lines.map((l) => l.productId),
    );
    const planned = input.lines.map((line, i) =>
      this.planLine(line, i, requireProduct(products, line.productId, `lines.${i}.productId`)),
    );

    const total = roundMoney(planned.reduce((s, l) => s.add(l.amount), dec(0)));
    const payments = input.payments ?? [];
    const paid = checkPayments(payments, input.currency, total);

    const rate = await this.documents.rateFor(tx, documentDate);
    const doc = await this.documents.createHeader(tx, user, {
      type: DocumentType.PURCHASE,
      documentDate,
      currency: input.currency,
      rate,
      locationId: input.locationId,
      supplierId: input.supplierId,
      subtotal: total,
      total,
      costTotal: total,
      note: input.note,
    });

    for (const line of planned) {
      const lineId = uuidv7();
      await tx.documentLine.create({
        data: {
          id: lineId,
          companyId: cid,
          documentId: doc.id,
          productId: line.product.id,
          mode: line.mode,
          size: line.size,
          quantity: line.input.quantity,
          listPrice: line.input.unitPrice,
          unitPrice: line.input.unitPrice,
          amount: line.amount,
          costAmount: line.amount,
        },
      });
      const batchId = uuidv7();
      await tx.batch.create({
        data: {
          id: batchId,
          companyId: cid,
          productId: line.product.id,
          sourceLineId: lineId,
          currency: input.currency,
          rate,
          packCost: line.packCost,
          unitsPerPack: line.unitsPerPack,
          unitCost: line.unitCost,
          receivedAt: documentDate,
          packItems: {
            create: line.packItems.map((p) => ({
              companyId: cid,
              size: p.size,
              quantity: p.quantity,
            })),
          },
        },
      });
      const ref = {
        companyId: cid,
        documentId: doc.id,
        lineId,
        locationId: input.locationId,
        productId: line.product.id,
      };
      if (line.mode === LineMode.FULL_PACK) {
        await this.stock.addFullPacks(tx, ref, batchId, line.input.quantity, line.packCost ?? 0);
      } else {
        await this.stock.addPieces(tx, ref, batchId, line.size, line.input.quantity, line.unitCost);
      }
    }

    await this.documents.writePayments(tx, cid, doc.id, payments, -1);
    const unpaid = total.sub(paid);
    if (unpaid.gt(0)) {
      await this.documents.addSupplierDebt(
        tx,
        cid,
        doc.id,
        input.supplierId,
        input.currency,
        new Prisma.Decimal(unpaid.toFixed(2)),
      );
    }
    await this.documents.logPost(tx, user, { ...doc, type: DocumentType.PURCHASE }, input);
    return doc.id;
  }

  private planLine(line: PurchaseLineInput, i: number, product: ProductForDoc): PlannedLine {
    const f = `lines.${i}`;
    if (!product.isActive) throw validationError(`${f}.productId`, 'product is not active');
    const unitPrice = dec(line.unitPrice);
    const amount = roundMoney(unitPrice.mul(line.quantity));

    if (product.unitKind === ProductUnitKind.PACKED) {
      if (line.mode !== LineMode.FULL_PACK) {
        throw validationError(`${f}.mode`, 'PACKED products are purchased as FULL_PACK');
      }
      if (line.size) throw validationError(`${f}.size`, 'size is only used for PIECE products');
      const packItems = line.packItems?.length
        ? line.packItems.map((p) => ({ size: p.size, quantity: p.quantity }))
        : (product.packConfig?.items ?? []).map((p) => ({ size: p.size, quantity: p.quantity }));
      const unitsPerPack = packItems.reduce((s, p) => s + p.quantity, 0);
      if (unitsPerPack <= 0) {
        throw validationError(`${f}.packItems`, 'pack composition is empty (no pack config)');
      }
      return {
        input: line,
        product,
        mode: LineMode.FULL_PACK,
        size: '',
        amount,
        packCost: unitPrice,
        unitsPerPack,
        unitCost: unitCostOf(unitPrice, unitsPerPack),
        packItems,
      };
    }

    if (line.mode !== LineMode.PIECE) {
      throw validationError(`${f}.mode`, 'PIECE products are purchased as PIECE');
    }
    if (line.packItems?.length) {
      throw validationError(`${f}.packItems`, 'packItems are only used for PACKED products');
    }
    const size = line.size ?? '';
    if (!product.sizes.some((s) => s.size === size && s.isActive)) {
      throw validationError(`${f}.size`, 'size must match an active size of the product');
    }
    return {
      input: line,
      product,
      mode: LineMode.PIECE,
      size,
      amount,
      packCost: null,
      unitsPerPack: null,
      unitCost: unitPrice,
      packItems: [],
    };
  }
}
