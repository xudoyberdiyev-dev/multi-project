import { Injectable } from '@nestjs/common';
import {
  Currency,
  Customer,
  DocumentType,
  LedgerKind,
  LineMode,
  LocationType,
  Prisma,
  ProductUnitKind,
  SaleKind,
} from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { ApiError, notFound, validationError } from '../common/errors/api-errors';
import { BusinessError } from '../common/errors/business-error';
import { IdempotencyRequest } from '../common/idempotency/idempotency-key.decorator';
import { uuidv7 } from '../common/ids/uuid7';
import { convertAmount, dec, roundMoney } from '../common/money/convert';
import { DEFAULT_LIMIT, decodeCursor, encodeCursor, Page } from '../common/pagination/cursor';
import { dateOnly, tashkentDate, tashkentDayEnd, tashkentDayStart } from '../common/time/tashkent';
import { DOCUMENT_TX_OPTIONS, DocumentsService } from '../documents/documents.service';
import { PrismaService } from '../prisma/prisma.service';
import { MovementRef, StockService, StockShortage } from '../stock/stock.service';
import {
  LineTake,
  loadActiveLocation,
  loadProducts,
  ProductForDoc,
  requireProduct,
  takeForLine,
  takesCost,
} from '../warehouse/warehouse.helpers';
import { SaleInput, SaleLineInput, SaleListQuery } from './sales.dto';
import {
  buildSaleView,
  saleInclude,
  SalePreview,
  SaleSummary,
  SaleView,
  toSaleSummary,
} from './sale.mapper';

type Tx = Prisma.TransactionClient;
type D = Prisma.Decimal;

/** Narxlangan qator (stokdan oldin, faqat katalog narxlari bo'yicha). */
interface PricedLine {
  index: number;
  input: SaleLineInput;
  product: ProductForDoc;
  mode: LineMode;
  /** UNIT/PIECE o'lchami; FULL_PACK/HALF_PACK — "". */
  size: string;
  /** FULL_PACK: qadoqlar; HALF_PACK: tanlangan juftlar jami; UNIT/PIECE: juft/dona. */
  quantity: number;
  /** HALF_PACK: xaridor tanlagan o'lchamlar. */
  picks: { size: string; quantity: number; gross: D; discount: D }[];
  /** Savdo valyutasidagi aniq birlik narxi (yaxlitlanmagan): FULL_PACK — qadoq, aks holda juft/dona. */
  exactUnitPrice: D;
  /** Boshlang'ich birlik narxi, 2 xona (FR-SAV-07). */
  listPrice: D;
  gross: D;
  discount: D;
  amount: D;
}

/** Qadoq ochish ehtiyoji (FR-OMB-06) yoki yarim qadoq uchun ochilgan qadoq. */
export interface PackOpeningNeed {
  lineIndex: number;
  productId: string;
  mode: LineMode;
  size: string;
  packs: number;
  /** Juft sotuvida `allowPackOpening: true` talab qilinadi; yarim qadoqda avtomatik. */
  requiresConfirmation: boolean;
}

interface LineOutcome {
  lineIndex: number;
  cost: D | null;
}

interface SaleComputation {
  locationId: string;
  customer: Customer | null;
  rate: D;
  priced: PricedLine[];
  subtotal: D;
  lineDiscountTotal: D;
  saleDiscount: D;
  discountTotal: D;
  total: D;
  paid: D;
  advanceAvailable: D;
  advanceUsed: D;
  amountDue: D;
  debt: D;
  dueDate: Date | null;
  customerRequired: boolean;
  outcomes: LineOutcome[];
  costTotal: D;
  openings: PackOpeningNeed[];
  shortages: StockShortage[];
  belowCostLines: number[];
  saleId: string;
}

/** Preview tranzaksiyasini bekor qilish uchun (hech narsa yozilmaydi). */
class PreviewRollback extends Error {
  constructor(public readonly result: SaleComputation) {
    super('preview rollback');
  }
}

/**
 * Savdo (FR-SAV-01..14): bitta hujjatda tovar, narx, chegirma, to'lov, avans va qarz.
 *
 * Bitta interaktiv tranzaksiya (NFR-05): mijoz balansi qulfi → kurs → sarlavha → qatorlar va
 * FIFO qoldiq (StockService, `FOR UPDATE`) → qadoq ochish (alohida QO hujjati, `relatedDocId`
 * = savdo) → to'lovlar → avans/qarz → summalar → audit.
 *
 * `preview` ayni shu kodni bajaradi, lekin xatolarni (yetishmovchilik, qadoq ochish, mijoz
 * kerakligi) yig'adi va oxirida tranzaksiyani bekor qiladi — hech narsa yozilmaydi (ADR-019 q. 8).
 */
@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: DocumentsService,
    private readonly stock: StockService,
  ) {}

  create(user: AuthUser, input: SaleInput, idem: IdempotencyRequest): Promise<SaleView> {
    return this.documents.postWith(
      user,
      idem,
      async (tx) => (await this.compute(tx, user, input, false)).saleId,
      (tx, id) => this.get(user, id, tx),
    );
  }

  async preview(user: AuthUser, input: SaleInput): Promise<SalePreview> {
    let result: SaleComputation | null = null;
    try {
      await this.prisma.$transaction(async (tx) => {
        throw new PreviewRollback(await this.compute(tx, user, input, true));
      }, DOCUMENT_TX_OPTIONS);
    } catch (err) {
      if (!(err instanceof PreviewRollback)) throw err;
      result = err.result;
    }
    if (!result) throw new Error('preview did not run');
    return this.toPreview(user, input, result);
  }

  async get(user: AuthUser, id: string, tx: Tx = this.prisma): Promise<SaleView> {
    const row = await tx.document.findFirst({
      where: { id, companyId: user.companyId, type: DocumentType.SALE },
      include: saleInclude,
    });
    if (!row) throw notFound('Sale not found');
    return buildSaleView(tx, row, user.permissions.has('cost.view'));
  }

  /** Savdolar: eng yangisi birinchi (documentDate, id kamayish tartibida). */
  async list(user: AuthUser, query: SaleListQuery): Promise<Page<SaleSummary>> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const and: Prisma.DocumentWhereInput[] = [
      { companyId: user.companyId, type: DocumentType.SALE },
    ];
    if (query.saleKind) and.push({ saleKind: query.saleKind });
    if (query.customerId) and.push({ customerId: query.customerId });
    if (query.locationId) and.push({ locationId: query.locationId });
    if (query.status) and.push({ status: query.status });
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
      include: { customer: { select: { name: true } } },
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    const canViewCost = user.permissions.has('cost.view');
    return {
      items: page.map((r) => toSaleSummary(r, canViewCost)),
      nextCursor:
        hasMore && last ? encodeCursor({ d: last.documentDate.toISOString(), i: last.id }) : null,
    };
  }

  // ───────────────────────────── hisob-kitob ─────────────────────────────

  private async compute(
    tx: Tx,
    user: AuthUser,
    input: SaleInput,
    dryRun: boolean,
  ): Promise<SaleComputation> {
    const cid = user.companyId;
    const now = new Date();
    const canDiscount = user.permissions.has('discount.give');
    const canOpen = user.permissions.has('pack.open');

    // 1. Joy (FR-SAV-01), mijoz (FR-SAV-02), tovarlar.
    const location = input.locationId
      ? await loadActiveLocation(tx, cid, input.locationId, 'locationId')
      : await this.defaultLocation(tx, cid, input.saleKind);
    let customer: Customer | null = null;
    if (input.customerId) {
      customer = await tx.customer.findFirst({ where: { id: input.customerId, companyId: cid } });
      if (!customer) throw validationError('customerId', 'customer not found');
      if (!customer.isActive) throw validationError('customerId', 'customer is not active');
    }
    let customerRequired = input.saleKind === SaleKind.WHOLESALE && !customer;
    if (customerRequired && !dryRun) {
      throw new BusinessError('CUSTOMER_REQUIRED', 'A customer is required for wholesale sales');
    }
    const products = await loadProducts(
      tx,
      cid,
      input.lines.map((l) => l.productId),
    );

    // 2. Mijoz balansi qulfi (avans, FR-SAV-10) — hujjat id sidan oldin (chek balansi uchun).
    const balance = customer
      ? await this.documents.lockCustomerBalance(tx, cid, customer.id, input.currency)
      : null;

    // 3. Kurs (FR-HIS-03) va narxlar (FR-SAV-05, -06).
    const rate = await this.documents.rateFor(tx, now);
    const priced = input.lines.map((line, i) =>
      this.priceLine(
        line,
        i,
        requireProduct(products, line.productId, `lines.${i}.productId`),
        input,
        rate,
      ),
    );

    // 4. Chegirma (FR-SAV-07): faqat `discount.give` bilan; summada.
    const saleDiscount = dec(input.discount ?? '0');
    const anyDiscount = saleDiscount.gt(0) || priced.some((l) => l.discount.gt(0));
    if (anyDiscount && !canDiscount) {
      throw new BusinessError('DISCOUNT_FORBIDDEN', 'You are not allowed to give discounts');
    }
    const subtotal = sum(priced.map((l) => l.gross));
    const lineDiscountTotal = sum(priced.map((l) => l.discount));
    const afterLines = subtotal.sub(lineDiscountTotal);
    if (saleDiscount.gt(afterLines)) {
      throw validationError('discount', 'discount cannot exceed the sale amount');
    }
    const total = afterLines.sub(saleDiscount);
    const discountTotal = lineDiscountTotal.add(saleDiscount);

    // 5. To'lovlar (FR-SAV-09), avans (FR-SAV-10), qarz (FR-SAV-06).
    const payments = input.payments ?? [];
    let paid = dec(0);
    payments.forEach((p, i) => {
      if (p.currency !== input.currency) {
        throw validationError(
          `payments.${i}.currency`,
          'payments must be in the sale currency (multi-currency payments are not supported yet)',
        );
      }
      const amount = dec(p.amount);
      if (amount.lte(0)) throw validationError(`payments.${i}.amount`, 'amount must be positive');
      paid = paid.add(amount);
    });
    const advanceAvailable = balance ? dec(balance.advance) : dec(0);
    const advanceUsed = Prisma.Decimal.min(advanceAvailable, total);
    const amountDue = total.sub(advanceUsed);
    if (paid.gt(amountDue)) {
      throw new BusinessError(
        'PAYMENT_MISMATCH',
        `Payments ${paid.toFixed(2)} exceed the amount due ${amountDue.toFixed(2)}` +
          (advanceUsed.gt(0) ? ` (total ${total.toFixed(2)} minus advance used)` : ''),
      );
    }
    const debt = amountDue.sub(paid);
    if (debt.gt(0) && !customer) {
      customerRequired = true;
      if (!dryRun) {
        throw new BusinessError('CUSTOMER_REQUIRED', 'A customer is required for a sale on credit');
      }
    }
    const dueDate = debt.gt(0) ? this.resolveDueDate(input.dueDate, customer, now) : null;

    // 6. Sarlavha.
    const sale = await this.documents.createHeader(tx, user, {
      type: DocumentType.SALE,
      documentDate: now,
      currency: input.currency,
      rate,
      locationId: location.id,
      customerId: customer?.id ?? null,
      saleKind: input.saleKind,
      subtotal,
      discountTotal,
      discountById: saleDiscount.gt(0) ? user.userId : null,
      total,
      dueDate,
      note: input.note,
    });

    // 7. Qatorlar va qoldiq (FR-SAV-03, -04, -11; FR-OMB-04, -06, -08).
    const ctx: StockContext = {
      tx,
      user,
      saleId: sale.id,
      locationId: location.id,
      currency: input.currency,
      rate,
      now,
      dryRun,
      canOpen,
      allowOpening: input.allowPackOpening === true,
      openDoc: null,
      openCost: new Map(),
      shortages: [],
      openings: [],
      blockedOpenings: [],
    };
    const outcomes = await this.runLines(ctx, priced);

    // 8. Tannarx va tannarxdan past qatorlar (FR-SAV-08, -11).
    const costTotal = sum(outcomes.map((o) => o.cost ?? dec(0)));
    const belowCostLines = this.belowCost(priced, outcomes, saleDiscount);

    // 9. To'lovlar, avans va qarz.
    await this.documents.writePayments(tx, user.companyId, sale.id, payments, 1);
    if (customer) {
      await this.documents.addCustomerLedger(
        tx,
        cid,
        sale.id,
        customer.id,
        LedgerKind.ADVANCE,
        input.currency,
        advanceUsed.negated(),
      );
      await this.documents.addCustomerLedger(
        tx,
        cid,
        sale.id,
        customer.id,
        LedgerKind.DEBT,
        input.currency,
        debt,
        dueDate,
      );
    }
    await tx.document.update({ where: { id: sale.id }, data: { costTotal } });
    if (!dryRun) {
      await this.documents.logPost(tx, user, { ...sale, type: DocumentType.SALE }, input);
    }

    return {
      locationId: location.id,
      customer,
      rate,
      priced,
      subtotal,
      lineDiscountTotal,
      saleDiscount,
      discountTotal,
      total,
      paid,
      advanceAvailable,
      advanceUsed,
      amountDue,
      debt,
      dueDate,
      customerRequired,
      outcomes,
      costTotal,
      openings: ctx.openings.sort((a, b) => a.lineIndex - b.lineIndex),
      shortages: sortShortages(ctx.shortages),
      belowCostLines,
      saleId: sale.id,
    };
  }

  /**
   * Narxlangan qatorlarni hujjatga yozadi va qoldiqdan chiqaradi (savdo va almashtirish uchun
   * umumiy). Qulflar barqaror tartibda (tovar, o'lcham) — parallel hujjatlarda deadlock kamayadi.
   * `dryRun` bo'lmasa yetishmovchilik va tasdiqlanmagan qadoq ochish — 409.
   */
  private async runLines(ctx: StockContext, priced: PricedLine[]): Promise<LineOutcome[]> {
    const canOpen = ctx.canOpen;
    const dryRun = ctx.dryRun;
    const order = [...priced].sort(
      (a, b) =>
        a.product.id.localeCompare(b.product.id) ||
        a.size.localeCompare(b.size) ||
        a.index - b.index,
    );
    const outcomes: LineOutcome[] = [];
    for (const line of order) outcomes.push(await this.postLine(ctx, line));
    outcomes.sort((a, b) => a.lineIndex - b.lineIndex);

    if (!dryRun) {
      if (ctx.shortages.length) {
        throw new BusinessError(
          'STOCK_INSUFFICIENT',
          'Not enough stock for one or more lines',
          sortShortages(ctx.shortages).map((s) => ({ ...s })),
        );
      }
      if (ctx.blockedOpenings.length) {
        const forbidden = !canOpen;
        throw new BusinessError(
          forbidden ? 'PACK_OPEN_FORBIDDEN' : 'PACK_OPEN_REQUIRED',
          forbidden
            ? 'Selling these pairs requires opening packs, but you are not allowed to open packs'
            : 'Selling these pairs requires opening packs; resend with allowPackOpening: true',
          ctx.blockedOpenings.map((o) => ({ ...o })),
        );
      }
    }
    await this.finishOpenDoc(ctx);

    return outcomes;
  }

  /**
   * Almashtirishda (EXCHANGE, FR-QAY-04) beriladigan tovar: savdo qoidalari bilan narxlanadi
   * (asl savdo turi va valyutasi, bugungi kurs) va FIFO chiqariladi (qadoq ochish — savdodagi kabi).
   * Chegirma berilmaydi. Qaytaradi: katalog narxidagi jami (`gross`) va tannarx.
   */
  async postExchangeGoods(
    tx: Tx,
    user: AuthUser,
    params: {
      documentId: string;
      locationId: string;
      saleKind: SaleKind;
      currency: Currency;
      rate: D;
      now: Date;
      lines: SaleLineInput[];
      allowPackOpening: boolean;
      /** Narxlangandan keyin, qoldiqqa tegishdan oldin (narx tengligi tekshiruvi). */
      checkGross?: (gross: D) => void;
    },
  ): Promise<{ gross: D; costTotal: D }> {
    const products = await loadProducts(
      tx,
      user.companyId,
      params.lines.map((l) => l.productId),
    );
    const priced = params.lines.map((line, i) => {
      if (line.discount !== undefined && !dec(line.discount).isZero()) {
        throw validationError(`newLines.${i}.discount`, 'discounts are not used in an exchange');
      }
      return this.priceLine(
        line,
        i,
        requireProduct(products, line.productId, `newLines.${i}.productId`),
        params,
        params.rate,
        'newLines',
      );
    });
    const gross = sum(priced.map((l) => l.gross));
    params.checkGross?.(gross);
    const ctx: StockContext = {
      tx,
      user,
      saleId: params.documentId,
      locationId: params.locationId,
      currency: params.currency,
      rate: params.rate,
      now: params.now,
      dryRun: false,
      canOpen: user.permissions.has('pack.open'),
      allowOpening: params.allowPackOpening,
      openDoc: null,
      openCost: new Map(),
      shortages: [],
      openings: [],
      blockedOpenings: [],
    };
    const outcomes = await this.runLines(ctx, priced);
    return {
      gross,
      costTotal: sum(outcomes.map((o) => o.cost ?? dec(0))),
    };
  }

  /**
   * Tovarning hozirgi katalog qiymati (savdo qoidalari bo'yicha): `quantity` qadoq, juft yoki dona.
   * Narx yo'q yoki tovar faol emas — null.
   */
  catalogValue(
    product: ProductForDoc,
    params: { saleKind: SaleKind; currency: Currency; rate: D },
    mode: LineMode,
    size: string,
    quantity: number,
  ): D | null {
    const line: SaleLineInput =
      mode === LineMode.FULL_PACK
        ? { productId: product.id, mode, quantity }
        : { productId: product.id, mode, size, quantity };
    try {
      return this.priceLine(line, 0, product, params, params.rate).gross;
    } catch (err) {
      if (err instanceof BusinessError || err instanceof ApiError) return null;
      throw err;
    }
  }

  /** FR-SAV-01: ulgurji — ombor, chakana — do'kon (faol, nomi bo'yicha birinchisi). */
  private async defaultLocation(tx: Tx, companyId: string, kind: SaleKind) {
    const type = kind === SaleKind.WHOLESALE ? LocationType.WAREHOUSE : LocationType.STORE;
    const location = await tx.location.findFirst({
      where: { companyId, type, isActive: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    if (!location) {
      throw validationError('locationId', `no active ${type} location; pass locationId`);
    }
    return location;
  }

  private resolveDueDate(value: string | null | undefined, customer: Customer | null, now: Date) {
    if (value) {
      if (value < tashkentDate(now)) {
        throw validationError('dueDate', 'dueDate cannot be in the past');
      }
      return dateOnly(value);
    }
    if (customer?.defaultDueDays === null || customer?.defaultDueDays === undefined) return null;
    const today = dateOnly(tashkentDate(now));
    return new Date(today.getTime() + customer.defaultDueDays * 86_400_000);
  }

  /** Narx turi savdo turidan (FR-SAV-05), mahsulot valyutasidan savdo valyutasiga (FR-SAV-06). */
  private priceLine(
    line: SaleLineInput,
    i: number,
    product: ProductForDoc,
    input: Pick<SaleInput, 'saleKind' | 'currency'>,
    rate: D,
    field = 'lines',
  ): PricedLine {
    const f = `${field}.${i}`;
    if (!product.isActive) throw validationError(`${f}.productId`, 'product is not active');
    const wholesale = input.saleKind === SaleKind.WHOLESALE;
    const priceRequired = () =>
      new BusinessError('PRICE_REQUIRED', 'The product has no price for this kind of sale', [
        { lineIndex: i, productId: product.id },
      ]);
    const toSale = (v: Prisma.Decimal.Value): D =>
      convertAmount(v.toString(), product.priceCurrency, input.currency, rate);

    let mode: LineMode;
    let size = '';
    let quantity: number;
    let picks: { size: string; quantity: number }[] = [];
    let exact: D;

    if (product.unitKind === ProductUnitKind.PACKED) {
      const totalUnits = product.packConfig?.totalUnits ?? 0;
      if (totalUnits <= 0) throw priceRequired();
      let packPrice: D;
      let pairPrice: D;
      if (wholesale) {
        if (!product.wholesalePackPrice) throw priceRequired();
        packPrice = toSale(product.wholesalePackPrice);
        pairPrice = packPrice.div(totalUnits);
      } else {
        if (!product.retailUnitPrice) throw priceRequired();
        pairPrice = toSale(product.retailUnitPrice);
        packPrice = pairPrice.mul(totalUnits);
      }
      if (line.items !== undefined && line.mode !== LineMode.HALF_PACK) {
        throw validationError(`${f}.items`, 'items are only used for HALF_PACK lines');
      }
      switch (line.mode) {
        case LineMode.FULL_PACK:
          if (line.size) throw validationError(`${f}.size`, 'size is not used for FULL_PACK lines');
          quantity = requireQuantity(line, f);
          mode = LineMode.FULL_PACK;
          exact = packPrice;
          break;
        case LineMode.HALF_PACK: {
          if (line.quantity !== undefined) {
            throw validationError(`${f}.quantity`, 'HALF_PACK lines take items, not quantity');
          }
          if (line.size) throw validationError(`${f}.size`, 'HALF_PACK lines take items, not size');
          if (!line.items?.length) {
            throw validationError(`${f}.items`, 'items are required for HALF_PACK lines');
          }
          picks = line.items.map((it) => ({ size: it.size, quantity: it.quantity }));
          const config = new Map(
            (product.packConfig?.items ?? []).map((c) => [c.size, c.quantity] as const),
          );
          quantity = picks.reduce((s, p) => s + p.quantity, 0);
          const bad = picks.filter((p) => (config.get(p.size) ?? 0) < p.quantity);
          if (bad.length || quantity >= totalUnits) {
            throw new BusinessError(
              'HALF_PACK_INVALID',
              bad.length
                ? 'Picked sizes exceed the pack composition'
                : 'All pairs of the pack were picked; sell it as FULL_PACK',
              (bad.length ? bad : picks).map((p) => ({
                lineIndex: i,
                size: p.size,
                requested: p.quantity,
                inPack: config.get(p.size) ?? 0,
              })),
            );
          }
          mode = LineMode.HALF_PACK;
          exact = pairPrice;
          break;
        }
        case LineMode.UNIT:
          if (!line.size) throw validationError(`${f}.size`, 'size is required for UNIT lines');
          size = line.size;
          quantity = requireQuantity(line, f);
          mode = LineMode.UNIT;
          exact = pairPrice;
          break;
        default:
          throw validationError(
            `${f}.mode`,
            'PACKED products are sold as FULL_PACK, HALF_PACK or UNIT',
          );
      }
    } else {
      if (line.mode !== LineMode.PIECE) {
        throw validationError(`${f}.mode`, 'PIECE products are sold as PIECE lines');
      }
      if (line.items !== undefined) {
        throw validationError(`${f}.items`, 'items are only used for HALF_PACK lines');
      }
      size = line.size ?? '';
      const ps = product.sizes.find((s) => s.size === size && s.isActive);
      if (!ps) throw validationError(`${f}.size`, 'size must match an active size of the product');
      quantity = requireQuantity(line, f);
      mode = LineMode.PIECE;
      exact = toSale(wholesale ? ps.wholesaleUnitPrice : ps.retailUnitPrice);
    }

    const pickRows = picks.map((p) => ({
      ...p,
      gross: roundMoney(exact.mul(p.quantity)),
      discount: dec(0),
    }));
    const gross = pickRows.length
      ? sum(pickRows.map((p) => p.gross))
      : roundMoney(exact.mul(quantity));
    const discount = dec(line.discount ?? '0');
    if (discount.gt(gross)) {
      throw validationError(`${f}.discount`, 'discount cannot exceed the line amount');
    }
    // Yarim qadoq chegirmasi o'lcham qatorlariga summa ulushi bo'yicha taqsimlanadi.
    if (pickRows.length && discount.gt(0)) {
      const shares = allocate(
        discount,
        pickRows.map((p) => p.gross),
      );
      pickRows.forEach((p, k) => (p.discount = shares[k]));
    }
    return {
      index: i,
      input: line,
      product,
      mode,
      size,
      quantity,
      picks: pickRows,
      exactUnitPrice: exact,
      listPrice: roundMoney(exact),
      gross,
      discount,
      amount: gross.sub(discount),
    };
  }

  /** Bitta kiritilgan qator: DocumentLine(lar) va FIFO qoldiq. */
  private async postLine(ctx: StockContext, line: PricedLine): Promise<LineOutcome> {
    const { tx, user } = ctx;
    const ref = (lineId: string | null): MovementRef => ({
      companyId: user.companyId,
      documentId: ctx.saleId,
      lineId,
      locationId: ctx.locationId,
      productId: line.product.id,
    });
    const writeLine = (
      id: string,
      data: { size: string; quantity: number; gross: D; discount: D; lineGroup: number },
    ) => {
      const amount = data.gross.sub(data.discount);
      return tx.documentLine.create({
        data: {
          id,
          companyId: user.companyId,
          documentId: ctx.saleId,
          productId: line.product.id,
          mode: line.mode,
          lineGroup: data.lineGroup,
          size: data.size,
          quantity: data.quantity,
          listPrice: line.listPrice,
          unitPrice: roundMoney(amount.div(data.quantity)),
          discountAmount: data.discount,
          discountById: data.discount.gt(0) ? user.userId : null,
          amount,
        },
      });
    };
    const setCost = (id: string, cost: D) =>
      tx.documentLine.update({ where: { id }, data: { costAmount: cost } });

    if (line.mode === LineMode.HALF_PACK) {
      const ids = line.picks.map(() => uuidv7());
      for (const [k, p] of line.picks.entries()) {
        await writeLine(ids[k], { ...p, lineGroup: line.index + 1 });
      }
      const open = await this.openDocRef(ctx, line, LineMode.HALF_PACK);
      const taken = await this.stock.takeFullPacks(tx, open.ref, 1);
      if (!taken.ok) {
        ctx.shortages.push({
          lineIndex: line.index,
          productId: line.product.id,
          size: '',
          requested: 1,
          available: taken.available,
        });
        return { lineIndex: line.index, cost: null };
      }
      const t = taken.takes[0];
      this.addOpenCost(ctx, open.lineId, [
        { batchId: t.batchId, quantity: 1, currency: t.currency, cost: t.packCost },
      ]);
      const openPackId = await this.stock.openPackFromBatch(tx, open.ref, t.batchId, ctx.now);
      ctx.openings.push({
        lineIndex: line.index,
        productId: line.product.id,
        mode: LineMode.HALF_PACK,
        size: '',
        packs: 1,
        requiresConfirmation: false,
      });
      if (line.quantity >= t.unitsPerPack) {
        throw new BusinessError('HALF_PACK_INVALID', 'All pairs of the pack were picked', [
          { lineIndex: line.index, requested: line.quantity, inPack: t.unitsPerPack },
        ]);
      }
      let cost = dec(0);
      for (const [k, p] of line.picks.entries()) {
        const r = await this.stock.takeUnitsFromPack(
          tx,
          ref(ids[k]),
          openPackId,
          p.size,
          p.quantity,
        );
        if (!r.ok) {
          // Partiya tarkibi konfiguratsiyadan farq qiladi (FR-XAR-03).
          throw new BusinessError('HALF_PACK_INVALID', 'Picked sizes exceed the pack composition', [
            { lineIndex: line.index, size: p.size, requested: p.quantity, inPack: r.available },
          ]);
        }
        const c = takesCost(toLineTakes(r.takes), ctx.currency, ctx.rate);
        await setCost(ids[k], c);
        cost = cost.add(c);
      }
      return { lineIndex: line.index, cost };
    }

    const lineId = uuidv7();
    await writeLine(lineId, {
      size: line.size,
      quantity: line.quantity,
      gross: line.gross,
      discount: line.discount,
      lineGroup: 0,
    });
    let taken = await takeForLine(tx, this.stock, ref(lineId), line.mode, line.size, line.quantity);

    if (!taken.ok && line.mode === LineMode.UNIT) {
      // FR-OMB-06: ochiq qadoqlarda yetmasa — to'liq qadoq ochish taklifi.
      const need = line.quantity - taken.available;
      const probeRef = { ...ref(null) };
      const cover = await this.stock.takeFullPacksForSize(tx, probeRef, line.size, need, false);
      if (cover.ok) {
        const packs = cover.takes.reduce((s, t) => s + t.quantity, 0);
        const opening: PackOpeningNeed = {
          lineIndex: line.index,
          productId: line.product.id,
          mode: LineMode.UNIT,
          size: line.size,
          packs,
          requiresConfirmation: true,
        };
        ctx.openings.push(opening);
        if (!ctx.dryRun && !(ctx.allowOpening && ctx.canOpen)) {
          ctx.blockedOpenings.push(opening);
          return { lineIndex: line.index, cost: null };
        }
        const open = await this.openDocRef(ctx, line, LineMode.UNIT);
        const got = await this.stock.takeFullPacksForSize(tx, open.ref, line.size, need);
        if (!got.ok) throw new Error('pack coverage changed under lock');
        this.addOpenCost(
          ctx,
          open.lineId,
          got.takes.map((t) => ({
            batchId: t.batchId,
            quantity: t.quantity,
            currency: t.currency,
            cost: t.packCost,
          })),
        );
        for (const t of got.takes) {
          for (let k = 0; k < t.quantity; k++) {
            await this.stock.openPackFromBatch(tx, open.ref, t.batchId, ctx.now);
          }
        }
        taken = await takeForLine(tx, this.stock, ref(lineId), line.mode, line.size, line.quantity);
        if (!taken.ok) throw new Error('opened packs did not cover the line');
      } else {
        ctx.shortages.push({
          lineIndex: line.index,
          productId: line.product.id,
          size: line.size,
          requested: line.quantity,
          available: taken.available + cover.available,
        });
        return { lineIndex: line.index, cost: null };
      }
    } else if (!taken.ok) {
      ctx.shortages.push({
        lineIndex: line.index,
        productId: line.product.id,
        size: line.size,
        requested: line.quantity,
        available: taken.available,
      });
      return { lineIndex: line.index, cost: null };
    }
    const cost = takesCost(taken.takes, ctx.currency, ctx.rate);
    await setCost(lineId, cost);
    return { lineIndex: line.index, cost };
  }

  /**
   * Savdo ichida qadoq ochish alohida PACK_OPEN (QO) hujjatiga yoziladi (`relatedDocId` = savdo):
   * savdo bekor qilinsa juftlar ochiq qadoqqa qaytadi, qadoq to'liq qadoqqa aylanmaydi (FR-OMB-07).
   * Har savdo qatori uchun QO hujjatida bitta qator.
   */
  private async openDocRef(
    ctx: StockContext,
    line: PricedLine,
    mode: LineMode,
  ): Promise<{ ref: MovementRef; lineId: string }> {
    const { tx, user } = ctx;
    if (!ctx.openDoc) {
      const doc = await this.documents.createHeader(tx, user, {
        type: DocumentType.PACK_OPEN,
        documentDate: ctx.now,
        currency: Currency.UZS,
        rate: ctx.rate,
        locationId: ctx.locationId,
        relatedDocId: ctx.saleId,
        note: mode === LineMode.HALF_PACK ? 'Yarim qadoq savdosi' : 'Juft savdosi',
      });
      ctx.openDoc = { ...doc, lines: new Map() };
    }
    let lineId = ctx.openDoc.lines.get(line.index);
    if (!lineId) {
      lineId = uuidv7();
      await tx.documentLine.create({
        data: {
          id: lineId,
          companyId: user.companyId,
          documentId: ctx.openDoc.id,
          productId: line.product.id,
          mode: LineMode.FULL_PACK,
          quantity: 1,
          listPrice: 0,
          unitPrice: 0,
          amount: 0,
        },
      });
      ctx.openDoc.lines.set(line.index, lineId);
    }
    return {
      lineId,
      ref: {
        companyId: user.companyId,
        documentId: ctx.openDoc.id,
        lineId,
        locationId: ctx.locationId,
        productId: line.product.id,
      },
    };
  }

  private addOpenCost(ctx: StockContext, lineId: string, takes: LineTake[]): void {
    const prev = ctx.openCost.get(lineId) ?? [];
    ctx.openCost.set(lineId, [...prev, ...takes]);
  }

  /** QO hujjati: qator miqdori (ochilgan qadoqlar), tannarx so'mda (pack-openings kabi). */
  private async finishOpenDoc(ctx: StockContext): Promise<void> {
    if (!ctx.openDoc) return;
    const { tx, user } = ctx;
    let total = dec(0);
    for (const [lineId, takes] of ctx.openCost) {
      const cost = takesCost(takes, Currency.UZS, ctx.rate);
      total = total.add(cost);
      await tx.documentLine.update({
        where: { id: lineId },
        data: { quantity: takes.reduce((s, t) => s + t.quantity, 0), costAmount: cost },
      });
    }
    await tx.document.update({ where: { id: ctx.openDoc.id }, data: { costTotal: total } });
    if (!ctx.dryRun) {
      await this.documents.logPost(
        tx,
        user,
        { id: ctx.openDoc.id, number: ctx.openDoc.number, type: DocumentType.PACK_OPEN },
        { saleId: ctx.saleId },
      );
    }
  }

  /**
   * FR-SAV-08: qator summasi (butun savdo chegirmasi ulushi ayirilgan) tannarxdan past bo'lsa.
   */
  private belowCost(priced: PricedLine[], outcomes: LineOutcome[], saleDiscount: D): number[] {
    const shares = allocate(
      saleDiscount,
      priced.map((l) => l.amount),
    );
    const out: number[] = [];
    for (const o of outcomes) {
      if (!o.cost) continue;
      const effective = priced[o.lineIndex].amount.sub(shares[o.lineIndex]);
      if (effective.lt(o.cost)) out.push(o.lineIndex);
    }
    return out;
  }

  private toPreview(user: AuthUser, input: SaleInput, r: SaleComputation): SalePreview {
    const canViewCost = user.permissions.has('cost.view');
    const money = (v: D) => v.toFixed(2);
    return {
      saleKind: input.saleKind,
      locationId: r.locationId,
      customerId: r.customer?.id ?? null,
      currency: input.currency,
      rate: r.rate.toFixed(4),
      subtotal: money(r.subtotal),
      lineDiscountTotal: money(r.lineDiscountTotal),
      saleDiscount: money(r.saleDiscount),
      discountTotal: money(r.discountTotal),
      total: money(r.total),
      paid: money(r.paid),
      advanceAvailable: money(r.advanceAvailable),
      advanceUsed: money(r.advanceUsed),
      amountDue: money(r.amountDue),
      debt: money(r.debt),
      dueDate: r.dueDate ? r.dueDate.toISOString().slice(0, 10) : null,
      customerRequired: r.customerRequired,
      ...(canViewCost
        ? { costTotal: money(r.costTotal), profit: money(r.total.sub(r.costTotal)) }
        : {}),
      lines: r.priced.map((l) => {
        const o = r.outcomes[l.index];
        return {
          lineIndex: l.index,
          productId: l.product.id,
          mode: l.mode,
          size: l.size,
          quantity: l.quantity,
          items: l.picks.map((p) => ({ size: p.size, quantity: p.quantity })),
          listPrice: money(l.listPrice),
          gross: money(l.gross),
          discountAmount: money(l.discount),
          amount: money(l.amount),
          inStock: o.cost !== null,
          belowCost: r.belowCostLines.includes(l.index),
          ...(canViewCost ? { costAmount: o.cost ? money(o.cost) : null } : {}),
        };
      }),
      belowCostLines: r.belowCostLines,
      packOpenings: r.openings.map((o) => ({
        ...o,
        allowed: !o.requiresConfirmation || user.permissions.has('pack.open'),
      })),
      shortages: r.shortages.map((s) => ({ ...s })),
      ok:
        !r.customerRequired &&
        r.shortages.length === 0 &&
        r.openings.every((o) => !o.requiresConfirmation || user.permissions.has('pack.open')),
    };
  }
}

interface StockContext {
  tx: Tx;
  user: AuthUser;
  saleId: string;
  locationId: string;
  currency: Currency;
  rate: D;
  now: Date;
  dryRun: boolean;
  canOpen: boolean;
  allowOpening: boolean;
  openDoc: { id: string; number: string; lines: Map<number, string> } | null;
  /** QO qatori id → ochilgan qadoqlar (tannarx uchun). */
  openCost: Map<string, LineTake[]>;
  shortages: StockShortage[];
  openings: PackOpeningNeed[];
  blockedOpenings: PackOpeningNeed[];
}

function requireQuantity(line: SaleLineInput, f: string): number {
  if (line.quantity === undefined) throw validationError(`${f}.quantity`, 'quantity is required');
  return line.quantity;
}

function sum(values: D[]): D {
  return values.reduce((s, v) => s.add(v), dec(0));
}

function sortShortages(list: StockShortage[]): StockShortage[] {
  return [...list].sort((a, b) => a.lineIndex - b.lineIndex);
}

function toLineTakes(
  takes: { batchId: string; quantity: number; currency: Currency; unitCost: D }[],
): LineTake[] {
  return takes.map((t) => ({
    batchId: t.batchId,
    quantity: t.quantity,
    currency: t.currency,
    cost: t.unitCost,
  }));
}

/**
 * `amount` ni `weights` ulushlariga taqsimlaydi (2 xona); yaxlitlash qoldig'i oxirgi musbat
 * ulushga qo'shiladi, yig'indi aynan `amount` ga teng.
 */
export function allocate(amount: D, weights: D[]): D[] {
  const zero = new Prisma.Decimal(0);
  const totalWeight = weights.reduce((s, w) => s.add(w), zero);
  if (amount.isZero() || totalWeight.lte(0)) return weights.map(() => zero);
  const shares = weights.map((w) =>
    amount.mul(w).div(totalWeight).toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN),
  );
  const rest = amount.sub(shares.reduce((s, v) => s.add(v), zero));
  let last = weights.length - 1;
  while (last > 0 && weights[last].lte(0)) last--;
  shares[last] = shares[last].add(rest);
  return shares;
}
