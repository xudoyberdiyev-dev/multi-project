import { Injectable } from '@nestjs/common';
import {
  Currency,
  DocumentLine,
  DocumentStatus,
  DocumentType,
  LineMode,
  OpenPackOrigin,
  Prisma,
  SaleKind,
  WriteOffReason,
} from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { ApiError, validationError } from '../common/errors/api-errors';
import { BusinessError } from '../common/errors/business-error';
import { IdempotencyRequest } from '../common/idempotency/idempotency-key.decorator';
import { uuidv7 } from '../common/ids/uuid7';
import { costInCurrency, dec, roundMoney } from '../common/money/convert';
import { DocumentView } from '../documents/document.mapper';
import { DocumentsService } from '../documents/documents.service';
import { LedgerService } from '../documents/ledger.service';
import { allocate, SalesService } from '../sales/sales.service';
import { MovementRef, StockService } from '../stock/stock.service';
import {
  loadActiveLocation,
  loadProducts,
  ProductForDoc,
  requireProduct,
} from '../warehouse/warehouse.helpers';
import { PaymentLineInput } from '../warehouse/warehouse.dto';
import { ExchangeInput, ReturnLineInput, SaleReturnInput } from './returns.dto';

type Tx = Prisma.TransactionClient;
type D = Prisma.Decimal;

/** Qaytgan tovar shakli: butun qadoq, juft (ochiq qadoqqa) yoki dona. */
type ReturnForm = 'PACK' | 'PAIR' | 'PIECE';

/** Asl qatordagi bitta partiya: nechta sotilgan va qancha qaytgan. */
interface BatchState {
  batchId: string;
  currency: Currency;
  packCost: D;
  unitCost: D;
  unitsPerPack: number;
  /** Qadoq tarkibi: o'lcham → qadoqdagi juftlar (qadoqli asl qatorda). */
  composition: Map<string, number>;
  /** Qadoqli asl qator: sotilgan qadoqlar; aks holda juft/dona. */
  sold: number;
  /** Qaytgan butun qadoqlar (qadoqli asl qator). */
  returnedPacks: number;
  /** Qaytgan juft/dona, o'lcham bo'yicha. */
  returnedUnits: Map<string, number>;
}

interface SourceDoc {
  id: string;
  type: DocumentType;
  currency: Currency;
  rate: D;
}

/** Qaytariladigan asl qator holati (shu so'rovdagi oldingi qatorlar ham hisobga olinadi). */
interface SourceState {
  line: DocumentLine;
  doc: SourceDoc;
  product: ProductForDoc;
  /** Hujjat chegirmasi ulushidan keyingi sof summa (FR-QAY-05: chegirma bilan sotilgan narx). */
  net: D;
  batches: BatchState[];
  /** Qatorning jami birliklari: qadoqli — juftlarda, aks holda juft/dona. */
  totalUnits: number;
  returnedUnits: number;
  returnedAmount: D;
  returnedCost: D;
}

/** Bitta partiyadan qaytarilgan miqdor (qoldiqqa kiritish va brak uchun). */
interface ReturnTake {
  batchId: string;
  form: ReturnForm;
  size: string;
  quantity: number;
  unitCost: D;
}

/** Yozilgan qaytarish qatori. */
interface ReturnedLine {
  index: number;
  lineId: string;
  productId: string;
  mode: LineMode;
  size: string;
  quantity: number;
  value: D;
  cost: D;
  catalogValue: D;
  defective: boolean;
  takes: ReturnTake[];
}

interface ReturnOutcome {
  lines: ReturnedLine[];
  value: D;
  cost: D;
}

interface ReturnShortage {
  lineIndex: number;
  sourceLineId: string;
  size: string;
  requested: number;
  available: number;
}

/** Sotuvdagi savdo (qaytarish asosi). */
interface SaleHeader {
  id: string;
  currency: Currency;
  rate: D;
  locationId: string | null;
  customerId: string | null;
  saleKind: SaleKind | null;
}

const RETURN_TYPES = [DocumentType.SALE_RETURN, DocumentType.EXCHANGE];

/**
 * Qaytarish va almashtirish (FR-QAY-01..05, -07).
 *
 * Bitta interaktiv tranzaksiya: asl savdo qatori `FOR UPDATE` (bir savdoni parallel qaytarish
 * navbatga turadi) → mijoz balansi qulfi → qoldiqqa kiritish (StockService) → pul/qarz → brak.
 *  - qaytgan miqdor ≤ sotilgan − avval qaytgan (asl qator va partiya bo'yicha), aks holda
 *    409 RETURN_EXCEEDS_SALE;
 *  - butun qadoq to'liq qadoq qoldig'iga, juftlar ochiq qadoqqa (`OpenPack.origin = RETURN`);
 *    ochilgan qadoq hech qachon to'liq bo'lmaydi (FR-QAY-02);
 *  - tovar asl partiya tannarxi bilan qaytadi; qaytarish qatori `costAmount` — asl hujjat kursi
 *    bilan (foyda hisobotida savdo foydasi aynan kamayadi, FR-QAY-03);
 *  - qiymati — sotilgan narx, chegirma bilan (FR-QAY-05).
 */
@Injectable()
export class ReturnsService {
  constructor(
    private readonly documents: DocumentsService,
    private readonly ledger: LedgerService,
    private readonly stock: StockService,
    private readonly sales: SalesService,
  ) {}

  /**
   * POST /sale-returns: qiymat V = qaytgan tovar sotilgan narxda. Naqd qaytarish R ≤ V
   * (`payments`, savdo valyutasida, kassadan chiqadi); V − R mijoz qarzidan ayiriladi (avval shu
   * savdo qarzi), ortig'i avans (FR-QAY-05). Mijozsiz savdoda R = V bo'lishi shart.
   */
  createReturn(
    user: AuthUser,
    input: SaleReturnInput,
    idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.documents.post(user, idem, async (tx) => {
      const cid = user.companyId;
      this.assertDefectivePermission(user, input.lines);
      const sale = await this.lockSale(tx, cid, input.saleId);
      const party = sale.customerId ? { customerId: sale.customerId } : null;
      if (party) await this.ledger.lockBalance(tx, cid, party, sale.currency);
      const location = await this.returnLocation(tx, cid, sale, input.locationId);

      const payments = input.payments ?? [];
      const refund = sumPayments(payments, sale.currency);

      const now = new Date();
      const rate = await this.documents.rateFor(tx, now);
      const doc = await this.documents.createHeader(tx, user, {
        type: DocumentType.SALE_RETURN,
        documentDate: now,
        currency: sale.currency,
        rate,
        locationId: location,
        customerId: sale.customerId,
        saleKind: sale.saleKind,
        relatedDocId: sale.id,
        note: input.note,
      });
      const result = await this.receiveGoods(
        tx,
        user,
        sale,
        doc.id,
        location,
        input.lines,
        'lines',
        {
          rate,
          withCatalog: false,
        },
      );

      if (refund.gt(result.value)) {
        throw new BusinessError(
          'PAYMENT_MISMATCH',
          `Refund ${refund.toFixed(2)} exceeds the return value ${result.value.toFixed(2)} ${sale.currency}`,
        );
      }
      if (!party && !refund.eq(result.value)) {
        throw new BusinessError(
          'PAYMENT_MISMATCH',
          `A sale without a customer is refunded in full: refund ${result.value.toFixed(2)} ${sale.currency}`,
        );
      }
      await this.documents.writePayments(tx, cid, doc.id, payments, -1);
      const credit = result.value.sub(refund);
      if (party && credit.gt(0)) {
        await this.ledger.credit(tx, cid, doc.id, party, sale.currency, credit, {
          preferDocumentIds: [sale.id],
        });
      }
      await tx.document.update({
        where: { id: doc.id },
        data: { subtotal: result.value, total: result.value, costTotal: result.cost },
      });
      await this.writeOffDefective(tx, user, doc.id, location, result.lines, now, rate);
      await this.documents.logPost(tx, user, { ...doc, type: DocumentType.SALE_RETURN }, input);
      return doc.id;
    });
  }

  /**
   * POST /exchanges (FR-QAY-04): qaytgan tovar va berilgan tovar bitta EXCHANGE hujjatida.
   * Narxlar (asl savdo turi va valyutasidagi bugungi katalog narxi) teng bo'lishi shart, aks holda
   * 409 PRICE_MISMATCH. Pul harakati yo'q; berilgan tovar qatorlari summasi = qaytgan tovar
   * sotilgan narxi (keyin uni ham qaytarish mumkin). `costTotal` = berilgan − qaytgan tannarx.
   */
  createExchange(
    user: AuthUser,
    input: ExchangeInput,
    idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.documents.post(user, idem, async (tx) => {
      const cid = user.companyId;
      this.assertDefectivePermission(user, input.returnLines);
      const sale = await this.lockSale(tx, cid, input.saleId);
      if (!sale.saleKind) throw validationError('saleId', 'the document is not a sale');
      const location = await this.returnLocation(tx, cid, sale, input.locationId);

      const now = new Date();
      const rate = await this.documents.rateFor(tx, now);
      const doc = await this.documents.createHeader(tx, user, {
        type: DocumentType.EXCHANGE,
        documentDate: now,
        currency: sale.currency,
        rate,
        locationId: location,
        customerId: sale.customerId,
        saleKind: sale.saleKind,
        relatedDocId: sale.id,
        note: input.note,
      });
      const back = await this.receiveGoods(
        tx,
        user,
        sale,
        doc.id,
        location,
        input.returnLines,
        'returnLines',
        { rate, withCatalog: true },
      );
      const returnedCatalog = back.lines.reduce((s, l) => s.add(l.catalogValue), dec(0));

      const out = await this.sales.postExchangeGoods(tx, user, {
        documentId: doc.id,
        locationId: location,
        saleKind: sale.saleKind,
        currency: sale.currency,
        rate,
        now,
        lines: input.newLines,
        allowPackOpening: input.allowPackOpening === true,
        checkGross: (gross) => {
          if (gross.eq(returnedCatalog)) return;
          throw new BusinessError(
            'PRICE_MISMATCH',
            `Returned goods are worth ${returnedCatalog.toFixed(2)}, new goods ${gross.toFixed(2)} ${sale.currency}`,
            [
              {
                currency: sale.currency,
                returnedValue: returnedCatalog.toFixed(2),
                newValue: gross.toFixed(2),
              },
            ],
          );
        },
      });
      await this.spreadOutgoing(tx, doc.id, back.value);
      await tx.document.update({
        where: { id: doc.id },
        data: { subtotal: out.gross, total: 0, costTotal: out.costTotal.sub(back.cost) },
      });
      await this.writeOffDefective(tx, user, doc.id, location, back.lines, now, rate);
      await this.documents.logPost(tx, user, { ...doc, type: DocumentType.EXCHANGE }, input);
      return doc.id;
    });
  }

  // ───────────────────────────── qaytgan tovar ─────────────────────────────

  /**
   * Qaytarish qatorlarini yozadi va tovarni qoldiqqa kiritadi. Har qator qiymati — asl qator
   * sof summasining ulushi; qator oxirigacha qaytganda — aniq qoldiq (tiyinlar yo'qolmaydi).
   */
  private async receiveGoods(
    tx: Tx,
    user: AuthUser,
    sale: SaleHeader,
    documentId: string,
    locationId: string,
    lines: ReturnLineInput[],
    field: string,
    opts: { rate: D; withCatalog: boolean },
  ): Promise<ReturnOutcome> {
    const cid = user.companyId;
    const states = await this.loadSources(tx, cid, sale, lines, field);
    const shortages: ReturnShortage[] = [];
    const result: ReturnedLine[] = [];

    for (const [i, input] of lines.entries()) {
      const state = states.get(input.sourceLineId) as SourceState;
      const { form, size } = returnForm(state, input, `${field}.${i}`);
      const takes = planTakes(state, form, size, input.quantity);
      if (!takes) {
        shortages.push({
          lineIndex: i,
          sourceLineId: input.sourceLineId,
          size,
          requested: input.quantity,
          available: available(state, form, size),
        });
        continue;
      }
      // Qiymat va tannarx.
      const units = takes.reduce(
        (s, t) =>
          s +
          (t.form === 'PACK' ? t.quantity * batchOf(state, t.batchId).unitsPerPack : t.quantity),
        0,
      );
      let value: D;
      let cost: D;
      if (state.returnedUnits + units >= state.totalUnits) {
        value = state.net.sub(state.returnedAmount);
        cost = state.line.costAmount.sub(state.returnedCost);
      } else {
        value = roundMoney(state.net.mul(units).div(state.totalUnits));
        cost = takes.reduce(
          (s, t) =>
            s.add(
              costInCurrency(
                t.quantity,
                t.unitCost,
                batchOf(state, t.batchId).currency,
                state.doc.currency,
                state.doc.rate,
              ),
            ),
          dec(0),
        );
      }
      applyTakes(state, takes, units, value, cost);

      const mode =
        form === 'PACK' ? LineMode.FULL_PACK : form === 'PAIR' ? LineMode.UNIT : LineMode.PIECE;
      const lineUnitsPerPack =
        state.line.mode === LineMode.FULL_PACK
          ? state.line.quantity > 0
            ? Math.round(state.totalUnits / state.line.quantity)
            : 1
          : 1;
      const listPrice =
        state.line.mode === LineMode.FULL_PACK && form === 'PAIR'
          ? roundMoney(state.line.listPrice.div(lineUnitsPerPack))
          : state.line.listPrice;
      let catalogValue = dec(0);
      if (opts.withCatalog) {
        catalogValue =
          this.sales.catalogValue(
            state.product,
            { saleKind: sale.saleKind as SaleKind, currency: sale.currency, rate: opts.rate },
            mode,
            size,
            input.quantity,
          ) ?? roundMoney(listPrice.mul(input.quantity));
      }

      const lineId = uuidv7();
      await tx.documentLine.create({
        data: {
          id: lineId,
          companyId: cid,
          documentId,
          productId: state.line.productId,
          mode,
          size: form === 'PACK' ? '' : size,
          quantity: input.quantity,
          listPrice,
          unitPrice: roundMoney(value.div(input.quantity)),
          amount: value,
          costAmount: cost,
          sourceLineId: state.line.id,
          isIncoming: true,
        },
      });
      const ref: MovementRef = {
        companyId: cid,
        documentId,
        lineId,
        locationId,
        productId: state.line.productId,
      };
      const now = new Date();
      for (const t of takes) {
        if (t.form === 'PACK') {
          await this.stock.addFullPacks(tx, ref, t.batchId, t.quantity, t.unitCost);
        } else if (t.form === 'PAIR') {
          await this.stock.addUnits(
            tx,
            ref,
            t.batchId,
            t.size,
            t.quantity,
            t.unitCost,
            now,
            OpenPackOrigin.RETURN,
          );
        } else {
          await this.stock.addPieces(tx, ref, t.batchId, t.size, t.quantity, t.unitCost);
        }
      }
      result.push({
        index: i,
        lineId,
        productId: state.line.productId,
        mode,
        size: form === 'PACK' ? '' : size,
        quantity: input.quantity,
        value,
        cost,
        catalogValue,
        defective: input.defective === true,
        takes,
      });
    }

    if (shortages.length) {
      throw new BusinessError(
        'RETURN_EXCEEDS_SALE',
        'Cannot return more than was sold minus already returned',
        shortages.map((s) => ({ ...s })),
      );
    }
    return {
      lines: result,
      value: result.reduce((s, l) => s.add(l.value), dec(0)),
      cost: result.reduce((s, l) => s.add(l.cost), dec(0)),
    };
  }

  /** Asl qatorlar: savdo qatorlari va shu savdoga bog'liq almashtirishlarda berilgan tovar. */
  private async loadSources(
    tx: Tx,
    companyId: string,
    sale: SaleHeader,
    inputs: ReturnLineInput[],
    field: string,
  ): Promise<Map<string, SourceState>> {
    const ids = [...new Set(inputs.map((l) => l.sourceLineId))];
    const lines = await tx.documentLine.findMany({
      where: {
        companyId,
        id: { in: ids },
        isIncoming: false,
        OR: [
          { documentId: sale.id },
          {
            document: {
              type: DocumentType.EXCHANGE,
              status: DocumentStatus.POSTED,
              relatedDocId: sale.id,
            },
          },
        ],
      },
      include: {
        document: {
          select: { id: true, type: true, currency: true, rate: true, discountTotal: true },
        },
      },
    });
    const byId = new Map(lines.map((l) => [l.id, l]));
    inputs.forEach((l, i) => {
      if (!byId.has(l.sourceLineId)) {
        throw validationError(`${field}.${i}.sourceLineId`, 'line not found in this sale');
      }
    });
    const products = await loadProducts(
      tx,
      companyId,
      lines.map((l) => l.productId),
    );

    // Hujjat chegirmasi qatorlarga summa ulushi bo'yicha (faqat savdoda; almashtirishda yo'q).
    const nets = new Map<string, D>();
    for (const docId of new Set(lines.map((l) => l.documentId))) {
      const doc = lines.find((l) => l.documentId === docId)?.document;
      const all = await tx.documentLine.findMany({
        where: { documentId: docId, isIncoming: false },
        orderBy: { id: 'asc' },
        select: { id: true, amount: true, discountAmount: true },
      });
      let docDiscount = dec(0);
      if (doc?.type === DocumentType.SALE) {
        docDiscount = all.reduce((s, l) => s.sub(l.discountAmount), dec(doc.discountTotal));
        if (docDiscount.lt(0)) docDiscount = dec(0);
      }
      const shares = allocate(
        docDiscount,
        all.map((l) => l.amount),
      );
      all.forEach((l, k) => nets.set(l.id, l.amount.sub(shares[k])));
    }

    const states = new Map<string, SourceState>();
    for (const line of lines) {
      const sold = await tx.stockMovement.findMany({
        where: { companyId, documentId: line.documentId, lineId: line.id },
        orderBy: { id: 'asc' },
        include: { batch: { include: { packItems: true } } },
      });
      const returned = await tx.stockMovement.findMany({
        where: {
          companyId,
          quantity: { gt: 0 },
          line: { sourceLineId: line.id, isIncoming: true },
          document: { status: DocumentStatus.POSTED, type: { in: RETURN_TYPES } },
        },
        select: { batchId: true, form: true, size: true, quantity: true },
      });
      const sums = await tx.documentLine.aggregate({
        where: {
          sourceLineId: line.id,
          isIncoming: true,
          document: { status: DocumentStatus.POSTED, type: { in: RETURN_TYPES } },
        },
        _sum: { amount: true, costAmount: true },
      });

      const packed = line.mode === LineMode.FULL_PACK;
      const batches = new Map<string, BatchState>();
      for (const m of sold) {
        let b = batches.get(m.batchId);
        if (!b) {
          const composition = new Map(m.batch.packItems.map((p) => [p.size, p.quantity] as const));
          const fromItems = m.batch.packItems.reduce((s, p) => s + p.quantity, 0);
          b = {
            batchId: m.batchId,
            currency: m.batch.currency,
            packCost: m.batch.packCost ?? dec(0),
            unitCost: packed ? m.batch.unitCost : m.unitCost,
            unitsPerPack: m.batch.unitsPerPack ?? fromItems,
            composition,
            sold: 0,
            returnedPacks: 0,
            returnedUnits: new Map(),
          };
          batches.set(m.batchId, b);
        }
        b.sold += -m.quantity;
      }
      let returnedUnits = 0;
      for (const r of returned) {
        const b = batches.get(r.batchId);
        if (!b) continue;
        if (r.form === 'FULL_PACK') {
          b.returnedPacks += r.quantity;
          returnedUnits += r.quantity * b.unitsPerPack;
        } else {
          b.returnedUnits.set(r.size, (b.returnedUnits.get(r.size) ?? 0) + r.quantity);
          returnedUnits += r.quantity;
        }
      }
      const list = [...batches.values()];
      const totalUnits = packed
        ? list.reduce((s, b) => s + b.sold * b.unitsPerPack, 0)
        : list.reduce((s, b) => s + b.sold, 0);
      states.set(line.id, {
        line,
        doc: {
          id: line.document.id,
          type: line.document.type,
          currency: line.document.currency,
          rate: line.document.rate,
        },
        product: requireProduct(products, line.productId, `${field}.sourceLineId`),
        net: nets.get(line.id) ?? line.amount,
        batches: list,
        totalUnits,
        returnedUnits,
        returnedAmount: sums._sum.amount ?? dec(0),
        returnedCost: sums._sum.costAmount ?? dec(0),
      });
    }
    return states;
  }

  /** Almashtirishda berilgan tovar qatorlari summasi = qaytgan tovar qiymati (ulush bo'yicha). */
  private async spreadOutgoing(tx: Tx, documentId: string, value: D): Promise<void> {
    const out = await tx.documentLine.findMany({
      where: { documentId, isIncoming: false },
      orderBy: { id: 'asc' },
    });
    const shares = allocate(
      value,
      out.map((l) => l.amount),
    );
    for (const [k, l] of out.entries()) {
      const amount = shares[k];
      const discount = l.amount.sub(amount);
      await tx.documentLine.update({
        where: { id: l.id },
        data: {
          amount,
          unitPrice: roundMoney(amount.div(l.quantity)),
          discountAmount: discount.gt(0) ? discount : dec(0),
        },
      });
    }
  }

  /**
   * Brak bo'lib qaytgan tovar (FR-QAY-07): avval qaytariladi, keyin aynan shu partiyalardan
   * bog'langan brak hujjati (WRITE_OFF, sabab DAMAGED, `relatedDocId` = qaytarish).
   */
  private async writeOffDefective(
    tx: Tx,
    user: AuthUser,
    returnId: string,
    locationId: string,
    lines: ReturnedLine[],
    now: Date,
    rate: D,
  ): Promise<void> {
    const defective = lines.filter((l) => l.defective);
    if (!defective.length) return;
    const cid = user.companyId;
    const doc = await this.documents.createHeader(tx, user, {
      type: DocumentType.WRITE_OFF,
      documentDate: now,
      currency: Currency.UZS,
      rate,
      locationId,
      writeOffReason: WriteOffReason.DAMAGED,
      relatedDocId: returnId,
      note: 'Qaytarilgan brak tovar',
    });
    let costTotal = dec(0);
    for (const l of defective) {
      const lineId = uuidv7();
      await tx.documentLine.create({
        data: {
          id: lineId,
          companyId: cid,
          documentId: doc.id,
          productId: l.productId,
          mode: l.mode,
          size: l.size,
          quantity: l.quantity,
          listPrice: 0,
          unitPrice: 0,
          amount: 0,
        },
      });
      const ref: MovementRef = {
        companyId: cid,
        documentId: doc.id,
        lineId,
        locationId,
        productId: l.productId,
      };
      let cost = dec(0);
      for (const t of l.takes) {
        const filter = { batchIds: [t.batchId] };
        const taken =
          t.form === 'PACK'
            ? await this.stock.takeFullPacks(tx, ref, t.quantity, filter)
            : t.form === 'PAIR'
              ? await this.stock.takeUnits(tx, ref, t.size, t.quantity, filter)
              : await this.stock.takePieces(tx, ref, t.size, t.quantity, filter);
        if (!taken.ok) throw new Error('returned goods are not in stock for the write-off');
        for (const k of taken.takes) {
          const unit = 'packCost' in k && t.form === 'PACK' ? k.packCost : k.unitCost;
          cost = cost.add(costInCurrency(k.quantity, unit, k.currency, Currency.UZS, rate));
        }
      }
      costTotal = costTotal.add(cost);
      await tx.documentLine.update({ where: { id: lineId }, data: { costAmount: cost } });
    }
    await tx.document.update({ where: { id: doc.id }, data: { costTotal } });
    await this.documents.logPost(
      tx,
      user,
      { ...doc, type: DocumentType.WRITE_OFF },
      { relatedDocId: returnId, lines: defective.map((l) => l.index) },
    );
  }

  // ───────────────────────────── yordamchilar ─────────────────────────────

  /** Asl savdoni qulflaydi: bir savdoni parallel qaytarish/bekor qilish navbatga turadi. */
  private async lockSale(tx: Tx, companyId: string, saleId: string): Promise<SaleHeader> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Document"
      WHERE id = ${saleId}::uuid AND "companyId" = ${companyId}::uuid
      FOR UPDATE`;
    if (!locked.length) throw validationError('saleId', 'sale not found');
    const sale = await tx.document.findUniqueOrThrow({ where: { id: saleId } });
    if (sale.type !== DocumentType.SALE)
      throw validationError('saleId', 'the document is not a sale');
    if (sale.status !== DocumentStatus.POSTED) {
      throw new BusinessError('ALREADY_CANCELLED', 'The sale is cancelled');
    }
    return {
      id: sale.id,
      currency: sale.currency,
      rate: sale.rate,
      locationId: sale.locationId,
      customerId: sale.customerId,
      saleKind: sale.saleKind,
    };
  }

  private async returnLocation(
    tx: Tx,
    companyId: string,
    sale: SaleHeader,
    locationId: string | null | undefined,
  ): Promise<string> {
    if (locationId) return (await loadActiveLocation(tx, companyId, locationId, 'locationId')).id;
    if (!sale.locationId) throw validationError('locationId', 'locationId is required');
    return (await loadActiveLocation(tx, companyId, sale.locationId, 'locationId')).id;
  }

  /** Brak qilish — `writeoff.create` huquqi bilan (FR-QAY-07). */
  private assertDefectivePermission(user: AuthUser, lines: ReturnLineInput[]): void {
    if (lines.some((l) => l.defective) && !user.permissions.has('writeoff.create')) {
      throw new ApiError('FORBIDDEN', 'Missing permission: writeoff.create (defective goods)');
    }
  }
}

// ───────────────────────────── sof funksiyalar ─────────────────────────────

function sumPayments(payments: PaymentLineInput[], currency: Currency): D {
  let total = dec(0);
  payments.forEach((p, i) => {
    if (p.currency !== currency) {
      throw validationError(`payments.${i}.currency`, 'refunds are paid in the sale currency');
    }
    const amount = dec(p.amount);
    if (amount.lte(0)) throw validationError(`payments.${i}.amount`, 'amount must be positive');
    total = total.add(amount);
  });
  return total;
}

/** Qaytarish shakli asl qator turidan va `size` dan. */
function returnForm(
  state: SourceState,
  input: ReturnLineInput,
  f: string,
): { form: ReturnForm; size: string } {
  const line = state.line;
  switch (line.mode) {
    case LineMode.FULL_PACK: {
      if (input.size === undefined || input.size === '') return { form: 'PACK', size: '' };
      const known = state.batches.some((b) => (b.composition.get(input.size as string) ?? 0) > 0);
      if (!known) throw validationError(`${f}.size`, 'size is not in the pack composition');
      return { form: 'PAIR', size: input.size };
    }
    case LineMode.HALF_PACK:
    case LineMode.UNIT:
      if (input.size !== undefined && input.size !== line.size) {
        throw validationError(`${f}.size`, 'size must match the sold line');
      }
      return { form: 'PAIR', size: line.size };
    default:
      if (input.size !== undefined && input.size !== line.size) {
        throw validationError(`${f}.size`, 'size must match the sold line');
      }
      return { form: 'PIECE', size: line.size };
  }
}

function brokenPacks(b: BatchState): number {
  let broken = 0;
  for (const [size, n] of b.returnedUnits) {
    const per = b.composition.get(size) ?? 0;
    if (per > 0) broken = Math.max(broken, Math.ceil(n / per));
  }
  return broken;
}

/** Partiyada qaytarish mumkin bo'lgan miqdor. */
function availableIn(state: SourceState, b: BatchState, form: ReturnForm, size: string): number {
  if (state.line.mode === LineMode.FULL_PACK) {
    if (form === 'PACK') return Math.max(0, b.sold - b.returnedPacks - brokenPacks(b));
    const per = b.composition.get(size) ?? 0;
    return Math.max(0, (b.sold - b.returnedPacks) * per - (b.returnedUnits.get(size) ?? 0));
  }
  return Math.max(0, b.sold - (b.returnedUnits.get(size) ?? 0));
}

function available(state: SourceState, form: ReturnForm, size: string): number {
  return state.batches.reduce((s, b) => s + availableIn(state, b, form, size), 0);
}

/** Partiyalar bo'yicha taqsimlash (asl chiqim tartibida); yetmasa — null. */
function planTakes(
  state: SourceState,
  form: ReturnForm,
  size: string,
  quantity: number,
): ReturnTake[] | null {
  if (available(state, form, size) < quantity) return null;
  const takes: ReturnTake[] = [];
  let left = quantity;
  for (const b of state.batches) {
    if (left === 0) break;
    const n = Math.min(left, availableIn(state, b, form, size));
    if (n <= 0) continue;
    left -= n;
    takes.push({
      batchId: b.batchId,
      form,
      size: form === 'PACK' ? '' : size,
      quantity: n,
      unitCost: form === 'PACK' ? b.packCost : b.unitCost,
    });
  }
  return takes;
}

function applyTakes(
  state: SourceState,
  takes: ReturnTake[],
  units: number,
  value: D,
  cost: D,
): void {
  for (const t of takes) {
    const b = batchOf(state, t.batchId);
    if (t.form === 'PACK') b.returnedPacks += t.quantity;
    else b.returnedUnits.set(t.size, (b.returnedUnits.get(t.size) ?? 0) + t.quantity);
  }
  state.returnedUnits += units;
  state.returnedAmount = state.returnedAmount.add(value);
  state.returnedCost = state.returnedCost.add(cost);
}

function batchOf(state: SourceState, batchId: string): BatchState {
  return state.batches.find((b) => b.batchId === batchId) as BatchState;
}
