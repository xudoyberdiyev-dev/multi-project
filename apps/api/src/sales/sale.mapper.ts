import {
  Currency,
  DocumentStatus,
  DocumentType,
  LedgerKind,
  LineMode,
  PaymentMethod,
  Prisma,
  SaleKind,
} from '@prisma/client';
import { dec } from '../common/money/convert';
import { formatMoney, formatUnit } from '../common/money/money';
import { formatDateOnly } from '../common/time/tashkent';
import { StockShortage } from '../stock/stock.service';

type Tx = Prisma.TransactionClient;

export const saleInclude = {
  lines: { orderBy: { id: 'asc' } },
  payments: { orderBy: { id: 'asc' } },
  ledger: { orderBy: { id: 'asc' } },
  reversedBy: { select: { id: true } },
  customer: { select: { id: true, name: true, phone: true } },
  company: { select: { name: true, phone: true, address: true } },
  relatedTo: {
    where: { type: DocumentType.PACK_OPEN },
    orderBy: { id: 'asc' },
    select: { id: true, number: true, status: true },
  },
} satisfies Prisma.DocumentInclude;

export type SaleRow = Prisma.DocumentGetPayload<{ include: typeof saleInclude }>;

export interface SaleLineView {
  id: string;
  productId: string;
  mode: LineMode;
  /** Yarim qadoq qatorlari bitta guruhda (kiritilgan qator raqami + 1); boshqalarida 0. */
  lineGroup: number;
  size: string;
  /** FULL_PACK: qadoqlar; boshqalarida juft/dona. */
  quantity: number;
  /** Boshlang'ich birlik narxi (katalogdan, savdo valyutasida). */
  listPrice: string;
  /** Yakuniy birlik narxi = amount / quantity. */
  unitPrice: string;
  discountAmount: string;
  discountById: string | null;
  amount: string;
  /** FIFO tannarx, savdo valyutasida (FR-SAV-11); faqat `cost.view` bilan. */
  costAmount?: string;
}

export interface SaleSummary {
  id: string;
  number: string;
  status: DocumentStatus;
  documentDate: string;
  saleKind: SaleKind;
  locationId: string | null;
  customerId: string | null;
  customerName: string | null;
  currency: Currency;
  total: string;
  /** Faqat `cost.view` bilan. */
  profit?: string;
}

export interface SaleView extends Omit<SaleSummary, 'customerName'> {
  type: 'SALE';
  rate: string;
  subtotal: string;
  /** Qator chegirmalari + butun savdo chegirmasi. */
  discountTotal: string;
  /** Butun savdo chegirmasi (FR-SAV-07). */
  saleDiscount: string;
  /** Butun savdo chegirmasini bergan foydalanuvchi; vaqti — `createdAt`. */
  discountById: string | null;
  costTotal?: string;
  /** To'lovlar yig'indisi (savdo valyutasida). */
  paid: string;
  /** Ishlatilgan avans (FR-SAV-10). */
  advanceUsed: string;
  /** Savdo qarzi (FR-SAV-06). */
  debt: string;
  dueDate: string | null;
  note: string | null;
  reversedById: string | null;
  createdById: string;
  createdAt: string;
  lines: SaleLineView[];
  payments: { id: string; method: PaymentMethod; currency: Currency; amount: string }[];
  /** Savdo uchun avtomatik ochilgan qadoqlar hujjatlari (QO). */
  packOpenings: { id: string; number: string; status: DocumentStatus }[];
  /** Chek uchun ma'lumot (FR-SAV-12; PDF va chop etish — Sprint 5). */
  receipt: SaleReceipt;
}

export interface SaleReceipt {
  company: { name: string; phone: string | null; address: string | null };
  customer: { id: string; name: string; phone: string | null } | null;
  /** Mijozning shu savdodan keyingi balansi, savdo valyutasida. */
  customerBalance: { currency: Currency; debt: string; advance: string } | null;
}

export interface SalePreviewLine {
  lineIndex: number;
  productId: string;
  mode: LineMode;
  size: string;
  quantity: number;
  items: { size: string; quantity: number }[];
  listPrice: string;
  gross: string;
  discountAmount: string;
  amount: string;
  /** Qoldiq yetadimi (qadoq ochish bilan birga). */
  inStock: boolean;
  /** FR-SAV-08: ogohlantirish (tannarx `cost.view` siz ko'rsatilmaydi). */
  belowCost: boolean;
  costAmount?: string | null;
}

export interface SalePreview {
  saleKind: SaleKind;
  locationId: string;
  customerId: string | null;
  currency: Currency;
  rate: string;
  subtotal: string;
  lineDiscountTotal: string;
  saleDiscount: string;
  discountTotal: string;
  total: string;
  paid: string;
  advanceAvailable: string;
  advanceUsed: string;
  /** total − advanceUsed: to'lanishi kerak bo'lgan summa. */
  amountDue: string;
  debt: string;
  dueDate: string | null;
  /** Ulgurji yoki nasiya savdo, lekin mijoz tanlanmagan (FR-SAV-02). */
  customerRequired: boolean;
  costTotal?: string;
  profit?: string;
  lines: SalePreviewLine[];
  belowCostLines: number[];
  packOpenings: {
    lineIndex: number;
    productId: string;
    mode: LineMode;
    size: string;
    packs: number;
    requiresConfirmation: boolean;
    allowed: boolean;
  }[];
  shortages: StockShortage[];
  /** Hozirgi ko'rinishda tasdiqlash mumkinmi (allowPackOpening dan tashqari). */
  ok: boolean;
}

type SummaryRow = Pick<
  SaleRow,
  | 'id'
  | 'number'
  | 'status'
  | 'documentDate'
  | 'saleKind'
  | 'locationId'
  | 'customerId'
  | 'currency'
  | 'total'
  | 'costTotal'
> & { customer: { name: string } | null };

export function toSaleSummary(d: SummaryRow, canViewCost: boolean): SaleSummary {
  return {
    id: d.id,
    number: d.number,
    status: d.status,
    documentDate: d.documentDate.toISOString(),
    saleKind: d.saleKind ?? SaleKind.RETAIL,
    locationId: d.locationId,
    customerId: d.customerId,
    customerName: d.customer?.name ?? null,
    currency: d.currency,
    total: formatMoney(d.total),
    ...(canViewCost ? { profit: formatMoney(d.total.sub(d.costTotal)) } : {}),
  };
}

/** `cost.view` bo'lmasa costTotal, profit va qator costAmount olib tashlanadi (ADR-019 q. 7). */
export async function buildSaleView(tx: Tx, d: SaleRow, canViewCost: boolean): Promise<SaleView> {
  const zero = dec(0);
  const lineDiscounts = d.lines.reduce((s, l) => s.add(l.discountAmount), zero);
  const paid = d.payments.reduce((s, p) => s.add(p.amount), zero);
  const ownLedger = d.ledger.filter((e) => e.customerId);
  const advanceUsed = ownLedger
    .filter((e) => e.kind === LedgerKind.ADVANCE)
    .reduce((s, e) => s.add(e.amount), zero)
    .negated();
  const debt = ownLedger
    .filter((e) => e.kind === LedgerKind.DEBT)
    .reduce((s, e) => s.add(e.amount), zero);

  return {
    ...toSaleSummary(d, canViewCost),
    type: 'SALE',
    rate: formatUnit(d.rate),
    subtotal: formatMoney(d.subtotal),
    discountTotal: formatMoney(d.discountTotal),
    saleDiscount: formatMoney(d.discountTotal.sub(lineDiscounts)),
    discountById: d.discountById,
    ...(canViewCost ? { costTotal: formatMoney(d.costTotal) } : {}),
    paid: formatMoney(paid),
    advanceUsed: formatMoney(advanceUsed),
    debt: formatMoney(debt),
    dueDate: d.dueDate ? formatDateOnly(d.dueDate) : null,
    note: d.note,
    reversedById: d.reversedBy?.id ?? null,
    createdById: d.createdById,
    createdAt: d.createdAt.toISOString(),
    lines: d.lines.map((l) => ({
      id: l.id,
      productId: l.productId,
      mode: l.mode,
      lineGroup: l.lineGroup,
      size: l.size,
      quantity: l.quantity,
      listPrice: formatMoney(l.listPrice),
      unitPrice: formatMoney(l.unitPrice),
      discountAmount: formatMoney(l.discountAmount),
      discountById: l.discountById,
      amount: formatMoney(l.amount),
      ...(canViewCost ? { costAmount: formatMoney(l.costAmount) } : {}),
    })),
    payments: d.payments.map((p) => ({
      id: p.id,
      method: p.method,
      currency: p.currency,
      amount: formatMoney(p.amount),
    })),
    packOpenings: d.relatedTo.map((r) => ({ id: r.id, number: r.number, status: r.status })),
    receipt: {
      company: { name: d.company.name, phone: d.company.phone, address: d.company.address },
      customer: d.customer,
      customerBalance: d.customerId ? await balanceAfterSale(tx, d) : null,
    },
  };
}

/**
 * Mijozning shu savdodan keyingi qarzi va avansi (chek uchun, FR-SAV-12): shu valyutadagi
 * barcha ledger yozuvlari yig'indisi, savdoning oxirgi yozuvigacha (id — UUIDv7, vaqt tartibida;
 * savdo mijoz balansini qulflab yoziladi, shuning uchun tartib ishonchli). Yozuvsiz savdoda
 * chegara — savdo hujjati id si (u ham balans qulfidan keyin yaratiladi).
 */
async function balanceAfterSale(
  tx: Tx,
  d: SaleRow,
): Promise<{ currency: Currency; debt: string; advance: string }> {
  const own = d.ledger.filter((e) => e.customerId === d.customerId && e.currency === d.currency);
  const boundary = own.length ? own[own.length - 1].id : d.id;
  const rows = await tx.counterpartyLedger.groupBy({
    by: ['kind'],
    where: {
      companyId: d.companyId,
      customerId: d.customerId,
      currency: d.currency,
      id: { lte: boundary },
    },
    _sum: { amount: true },
  });
  const of = (kind: LedgerKind) => rows.find((r) => r.kind === kind)?._sum.amount ?? dec(0);
  return {
    currency: d.currency,
    debt: formatMoney(of(LedgerKind.DEBT)),
    advance: formatMoney(of(LedgerKind.ADVANCE)),
  };
}
