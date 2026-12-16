import { Injectable, Logger } from '@nestjs/common';
import {
  Currency,
  DocumentStatus,
  DocumentType,
  LedgerKind,
  LineMode,
  Locale,
} from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { notFound, validationError } from '../common/errors/api-errors';
import { dec } from '../common/money/convert';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReceiptData, ReceiptFormat, ReceiptKind, renderReceiptPdf } from './receipt-pdf';

const SUPPORTED: ReadonlySet<DocumentType> = new Set<DocumentType>([
  DocumentType.SALE,
  DocumentType.SALE_RETURN,
  DocumentType.EXCHANGE,
  DocumentType.CUSTOMER_PAYMENT,
]);

export interface ReceiptFile {
  filename: string;
  body: Buffer;
}

/**
 * Chek / nakladnoy PDF (FR-SAV-12, S-26): savdo, qaytarish, almashtirish va mijoz to'lovi.
 * Har so'rovda yangidan yaratiladi (saqlanmaydi). Mijoz balansi — hujjatdan keyingi holat
 * (savdo ko'rinishidagi `receipt.customerBalance` bilan bir xil qoida).
 */
@Injectable()
export class ReceiptsService {
  private readonly logger = new Logger(ReceiptsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  async render(
    user: AuthUser,
    id: string,
    format: ReceiptFormat,
    locale?: Locale,
  ): Promise<ReceiptFile> {
    const data = await this.load(user, id);
    const userLocale =
      locale ??
      (await this.prisma.user.findUnique({ where: { id: user.userId }, select: { locale: true } }))
        ?.locale ??
      Locale.UZ_LATN;
    const body = await renderReceiptPdf(data, { format, locale: userLocale });
    return { filename: `${data.number}.pdf`, body };
  }

  async load(user: AuthUser, id: string): Promise<ReceiptData> {
    const d = await this.prisma.document.findFirst({
      where: { id, companyId: user.companyId },
      include: {
        lines: {
          orderBy: { id: 'asc' },
          include: { product: { select: { article: true, name: true, color: true } } },
        },
        payments: { orderBy: { id: 'asc' } },
        ledger: { orderBy: { id: 'asc' } },
        customer: { select: { name: true, phone: true } },
        location: { select: { name: true } },
        company: { select: { name: true, phone: true, address: true, logoFileId: true } },
      },
    });
    if (!d) throw notFound('Document not found');
    if (!SUPPORTED.has(d.type)) {
      throw validationError(
        'id',
        'Receipts are available for SALE, SALE_RETURN, EXCHANGE and CUSTOMER_PAYMENT documents',
      );
    }

    let logo: Buffer | null = null;
    if (d.company.logoFileId) {
      try {
        logo = (await this.files.read(user.companyId, d.company.logoFileId)).body;
      } catch (err) {
        this.logger.warn(`logo not loaded: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // Mijoz balansi shu hujjatning oxirgi ledger yozuvigacha (id — UUIDv7, balans qulfidan keyin).
    const balances: ReceiptData['balances'] = [];
    if (d.customerId) {
      const own = d.ledger.filter((e) => e.customerId === d.customerId);
      const currencies = new Set<Currency>([d.currency, ...own.map((e) => e.currency)]);
      for (const currency of [...currencies].sort()) {
        const mine = own.filter((e) => e.currency === currency);
        const boundary = mine.length ? mine[mine.length - 1].id : d.id;
        const sums = await this.prisma.counterpartyLedger.groupBy({
          by: ['kind'],
          where: {
            companyId: d.companyId,
            customerId: d.customerId,
            currency,
            id: { lte: boundary },
          },
          _sum: { amount: true },
        });
        const of = (k: LedgerKind) => sums.find((s) => s.kind === k)?._sum.amount ?? dec(0);
        balances.push({
          currency,
          debt: of(LedgerKind.DEBT).toFixed(2),
          advance: of(LedgerKind.ADVANCE).toFixed(2),
        });
      }
    }

    const saleDebt =
      d.type === DocumentType.SALE
        ? d.ledger
            .filter(
              (e) =>
                e.customerId === d.customerId &&
                e.kind === LedgerKind.DEBT &&
                e.currency === d.currency &&
                e.amount.gt(0),
            )
            .reduce((s, e) => s.add(e.amount), dec(0))
        : null;

    const total =
      d.type === DocumentType.CUSTOMER_PAYMENT
        ? d.payments.reduce((s, p) => (p.currency === d.currency ? s.add(p.amount) : s), dec(0))
        : d.total;

    return {
      kind: d.type as ReceiptKind,
      number: d.number,
      documentDate: d.documentDate,
      cancelled: d.status === DocumentStatus.CANCELLED,
      company: {
        name: d.company.name,
        phone: d.company.phone,
        address: d.company.address,
        logo,
      },
      location: d.location?.name ?? null,
      customer: d.customer ? { name: d.customer.name, phone: d.customer.phone } : null,
      currency: d.currency,
      lines: d.lines.map((l) => ({
        name: [l.product.article, l.product.name, l.product.color].filter(Boolean).join(' '),
        size: l.size,
        quantity: l.quantity,
        unit:
          l.mode === LineMode.FULL_PACK
            ? ('qadoq' as const)
            : l.mode === LineMode.PIECE
              ? ('dona' as const)
              : ('juft' as const),
        unitPrice: l.unitPrice.toFixed(2),
        discount: l.discountAmount.toFixed(2),
        amount: l.amount.toFixed(2),
        incoming: l.isIncoming,
      })),
      subtotal: d.subtotal.toFixed(2),
      discountTotal: d.discountTotal.toFixed(2),
      total: dec(total).abs().toFixed(2),
      payments: d.payments.map((p) => ({
        method: p.method,
        currency: p.currency,
        amount: p.amount.abs().toFixed(2),
      })),
      debt: saleDebt ? saleDebt.toFixed(2) : null,
      balances,
      note: d.note,
    };
  }
}
