import { Currency, LineMode, Location, Prisma, ProductUnitKind } from '@prisma/client';
import { validationError } from '../common/errors/api-errors';
import { BusinessError } from '../common/errors/business-error';
import { costInCurrency, dec } from '../common/money/convert';
import { tashkentDate } from '../common/time/tashkent';
import { MovementRef, StockService } from '../stock/stock.service';
import { PaymentLineInput, StockLineInput } from './warehouse.dto';

type Tx = Prisma.TransactionClient;

export const productForDocInclude = {
  packConfig: { include: { items: true } },
  sizes: true,
} satisfies Prisma.ProductInclude;

export type ProductForDoc = Prisma.ProductGetPayload<{ include: typeof productForDocInclude }>;

/** Joy kompaniyaga tegishli va faol bo'lishi kerak, aks holda 400. */
export async function loadActiveLocation(
  tx: Tx,
  companyId: string,
  id: string,
  field: string,
): Promise<Location> {
  const location = await tx.location.findFirst({ where: { id, companyId } });
  if (!location) throw validationError(field, 'location not found');
  if (!location.isActive) throw validationError(field, 'location is not active');
  return location;
}

export async function loadProducts(
  tx: Tx,
  companyId: string,
  ids: string[],
): Promise<Map<string, ProductForDoc>> {
  const rows = await tx.product.findMany({
    where: { companyId, id: { in: [...new Set(ids)] } },
    include: productForDocInclude,
  });
  return new Map(rows.map((r) => [r.id, r]));
}

export function requireProduct(
  products: Map<string, ProductForDoc>,
  productId: string,
  field: string,
): ProductForDoc {
  const p = products.get(productId);
  if (!p) throw validationError(field, 'product not found');
  return p;
}

/**
 * Ko'chirish/brak qatori: tovar turi bilan rejim mosligi.
 *  - PACKED: FULL_PACK (o'lchamsiz) yoki UNIT (`size` majburiy);
 *  - PIECE: PIECE (`size` — dona o'lchami, o'lchamsiz tovarda "").
 */
export function resolveStockLine(
  line: StockLineInput,
  index: number,
  product: ProductForDoc,
): { mode: LineMode; size: string } {
  const f = `lines.${index}`;
  if (product.unitKind === ProductUnitKind.PACKED) {
    if (line.mode === LineMode.FULL_PACK) {
      if (line.size) throw validationError(`${f}.size`, 'size is not used for FULL_PACK lines');
      return { mode: line.mode, size: '' };
    }
    if (line.mode === LineMode.UNIT) {
      if (!line.size) throw validationError(`${f}.size`, 'size is required for UNIT lines');
      return { mode: line.mode, size: line.size };
    }
    throw validationError(`${f}.mode`, 'PACKED products use FULL_PACK or UNIT lines');
  }
  if (line.mode !== LineMode.PIECE) {
    throw validationError(`${f}.mode`, 'PIECE products use PIECE lines');
  }
  return { mode: line.mode, size: line.size ?? '' };
}

/** documentDate: berilmasa hozir; kelajakdagi kun (Asia/Tashkent) — 400. */
export function parseDocumentDate(value: string | undefined): Date {
  if (!value) return new Date();
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw validationError('documentDate', 'invalid date');
  if (tashkentDate(d) > tashkentDate()) {
    throw validationError('documentDate', 'documentDate cannot be in the future');
  }
  return d;
}

/**
 * To'lovlar: hozircha faqat hujjat valyutasida (aks holda 400), har biri > 0,
 * jami hujjat summasidan oshmasin (409 PAYMENT_MISMATCH). Qaytaradi: to'langan jami.
 */
export function checkPayments(
  payments: PaymentLineInput[],
  currency: Currency,
  total: Prisma.Decimal.Value,
): Prisma.Decimal {
  let paid = new Prisma.Decimal(0);
  payments.forEach((p, i) => {
    if (p.currency !== currency) {
      throw validationError(
        `payments.${i}.currency`,
        'payments must be in the document currency (multi-currency payments are not supported yet)',
      );
    }
    const amount = new Prisma.Decimal(p.amount);
    if (amount.lte(0)) throw validationError(`payments.${i}.amount`, 'amount must be positive');
    paid = paid.add(amount);
  });
  if (paid.gt(total)) {
    throw new BusinessError(
      'PAYMENT_MISMATCH',
      `Payments ${paid.toFixed(2)} exceed the document total ${new Prisma.Decimal(total).toFixed(2)}`,
    );
  }
  return paid;
}

export interface LineTake {
  batchId: string;
  quantity: number;
  currency: Currency;
  /** FULL_PACK: qadoq tannarxi; aks holda juft/dona tannarxi (partiya valyutasida). */
  cost: Prisma.Decimal;
  openPackId?: string;
}

/** Qator rejimiga qarab manbadan FIFO oladi (StockService orqali). */
export async function takeForLine(
  tx: Tx,
  stock: StockService,
  ref: MovementRef,
  mode: LineMode,
  size: string,
  quantity: number,
): Promise<{ ok: boolean; available: number; takes: LineTake[] }> {
  switch (mode) {
    case LineMode.FULL_PACK: {
      const r = await stock.takeFullPacks(tx, ref, quantity);
      return {
        ...r,
        takes: r.takes.map((t) => ({
          batchId: t.batchId,
          quantity: t.quantity,
          currency: t.currency,
          cost: t.packCost,
        })),
      };
    }
    case LineMode.UNIT: {
      const r = await stock.takeUnits(tx, ref, size, quantity);
      return {
        ...r,
        takes: r.takes.map((t) => ({
          batchId: t.batchId,
          quantity: t.quantity,
          currency: t.currency,
          cost: t.unitCost,
          openPackId: t.openPackId,
        })),
      };
    }
    case LineMode.PIECE: {
      const r = await stock.takePieces(tx, ref, size, quantity);
      return {
        ...r,
        takes: r.takes.map((t) => ({
          batchId: t.batchId,
          quantity: t.quantity,
          currency: t.currency,
          cost: t.unitCost,
        })),
      };
    }
    default:
      throw new Error(`Unsupported line mode ${mode}`);
  }
}

/** Olingan tovar tannarxi hujjat valyutasida (FR-HIS-04: hujjat kunidagi kurs). */
export function takesCost(
  takes: LineTake[],
  to: Currency,
  rate: Prisma.Decimal.Value,
): Prisma.Decimal {
  return takes.reduce(
    (sum, t) => sum.add(costInCurrency(t.quantity, t.cost, t.currency, to, rate)),
    dec(0),
  );
}
