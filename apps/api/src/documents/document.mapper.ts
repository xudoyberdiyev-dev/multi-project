import {
  Currency,
  DocumentStatus,
  DocumentType,
  ExpenseKind,
  LedgerKind,
  LineMode,
  PaymentMethod,
  Prisma,
  SaleKind,
  WriteOffReason,
} from '@prisma/client';
import { formatMoney, formatUnit } from '../common/money/money';
import { formatDateOnly } from '../common/time/tashkent';

export const documentInclude = {
  lines: { orderBy: { id: 'asc' }, include: { batch: { select: { id: true } } } },
  payments: { orderBy: { id: 'asc' } },
  reversedBy: { select: { id: true } },
  ledger: { orderBy: { id: 'asc' } },
  relatedTo: {
    orderBy: { id: 'asc' },
    select: { id: true, type: true, number: true, status: true },
  },
} satisfies Prisma.DocumentInclude;

export type DocumentRow = Prisma.DocumentGetPayload<{ include: typeof documentInclude }>;

export interface DocumentLineView {
  id: string;
  productId: string;
  mode: LineMode;
  size: string;
  quantity: number;
  listPrice: string;
  unitPrice: string;
  discountAmount: string;
  amount: string;
  /** FIFO tannarx, hujjat valyutasida; faqat `cost.view` bilan. */
  costAmount?: string;
  /** Kirim qatori yaratgan partiya (boshqa hujjatlarda null). */
  batchId: string | null;
  /** Qaytarish/almashtirish: asl savdo qatori (Sprint 4). */
  sourceLineId: string | null;
  /** Qaytarish/almashtirish: qaytgan tovar (true) yoki berilgan tovar (false). */
  isIncoming: boolean;
}

/** Qarz/avans harakati (FR-MIJ-05: boshqa valyutada to'lovning kursi va summasi). */
export interface LedgerEntryView {
  id: string;
  customerId: string | null;
  supplierId: string | null;
  kind: LedgerKind;
  currency: Currency;
  /** Ishorali: + qarz/avans oshdi, − kamaydi. */
  amount: string;
  dueDate: string | null;
  paidCurrency: Currency | null;
  paidAmount: string | null;
  conversionRate: string | null;
}

export interface PaymentView {
  id: string;
  method: PaymentMethod;
  currency: Currency;
  /** Ishorali: + kassaga kirdi, − chiqdi. */
  amount: string;
}

export interface DocumentSummary {
  id: string;
  type: DocumentType;
  number: string;
  status: DocumentStatus;
  documentDate: string;
  customerId: string | null;
  supplierId: string | null;
  currency: Currency;
  total: string;
}

export interface DocumentView extends DocumentSummary {
  locationId: string | null;
  toLocationId: string | null;
  rate: string;
  subtotal: string;
  discountTotal: string;
  costTotal?: string;
  expenseKind: ExpenseKind | null;
  writeOffReason: WriteOffReason | null;
  note: string | null;
  relatedDocId: string | null;
  reversalOfId: string | null;
  reversedById: string | null;
  createdById: string;
  createdAt: string;
  lines: DocumentLineView[];
  payments: PaymentView[];
  /** Sprint 4 (qo'shimcha maydonlar). */
  saleKind: SaleKind | null;
  dueDate: string | null;
  ledger: LedgerEntryView[];
  /** Shu hujjatga bog'langan hujjatlar (relatedDocId): QO, qaytarish, brak va h.k. */
  relatedDocuments: { id: string; type: DocumentType; number: string; status: DocumentStatus }[];
}

export function toLedgerEntryView(e: DocumentRow['ledger'][number]): LedgerEntryView {
  return {
    id: e.id,
    customerId: e.customerId,
    supplierId: e.supplierId,
    kind: e.kind,
    currency: e.currency,
    amount: formatMoney(e.amount),
    dueDate: e.dueDate ? formatDateOnly(e.dueDate) : null,
    paidCurrency: e.paidCurrency,
    paidAmount: formatMoney(e.paidAmount),
    conversionRate: formatUnit(e.conversionRate),
  };
}

type SummaryRow = Pick<
  DocumentRow,
  | 'id'
  | 'type'
  | 'number'
  | 'status'
  | 'documentDate'
  | 'customerId'
  | 'supplierId'
  | 'currency'
  | 'total'
>;

export function toDocumentSummary(d: SummaryRow): DocumentSummary {
  return {
    id: d.id,
    type: d.type,
    number: d.number,
    status: d.status,
    documentDate: d.documentDate.toISOString(),
    customerId: d.customerId,
    supplierId: d.supplierId,
    currency: d.currency,
    total: formatMoney(d.total),
  };
}

/** `cost.view` bo'lmasa costTotal va qator costAmount olib tashlanadi (ADR-019 qoida 7). */
export function toDocumentView(d: DocumentRow, canViewCost: boolean): DocumentView {
  return {
    ...toDocumentSummary(d),
    locationId: d.locationId,
    toLocationId: d.toLocationId,
    rate: formatUnit(d.rate),
    subtotal: formatMoney(d.subtotal),
    discountTotal: formatMoney(d.discountTotal),
    ...(canViewCost ? { costTotal: formatMoney(d.costTotal) } : {}),
    expenseKind: d.expenseKind,
    writeOffReason: d.writeOffReason,
    note: d.note,
    relatedDocId: d.relatedDocId,
    reversalOfId: d.reversalOfId,
    reversedById: d.reversedBy?.id ?? null,
    createdById: d.createdById,
    createdAt: d.createdAt.toISOString(),
    lines: d.lines.map((l) => ({
      id: l.id,
      productId: l.productId,
      mode: l.mode,
      size: l.size,
      quantity: l.quantity,
      listPrice: formatMoney(l.listPrice),
      unitPrice: formatMoney(l.unitPrice),
      discountAmount: formatMoney(l.discountAmount),
      amount: formatMoney(l.amount),
      ...(canViewCost ? { costAmount: formatMoney(l.costAmount) } : {}),
      batchId: l.batch?.id ?? null,
      sourceLineId: l.sourceLineId,
      isIncoming: l.isIncoming,
    })),
    payments: d.payments.map((p) => ({
      id: p.id,
      method: p.method,
      currency: p.currency,
      amount: formatMoney(p.amount),
    })),
    saleKind: d.saleKind,
    dueDate: d.dueDate ? formatDateOnly(d.dueDate) : null,
    ledger: d.ledger.map(toLedgerEntryView),
    relatedDocuments: d.relatedTo.map((r) => ({
      id: r.id,
      type: r.type,
      number: r.number,
      status: r.status,
    })),
  };
}
