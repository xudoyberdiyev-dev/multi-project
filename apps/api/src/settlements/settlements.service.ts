import { Injectable } from '@nestjs/common';
import { Currency, DocumentType, Prisma } from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { validationError } from '../common/errors/api-errors';
import { BusinessError } from '../common/errors/business-error';
import { IdempotencyRequest } from '../common/idempotency/idempotency-key.decorator';
import { convertAmount, dec, roundMoney } from '../common/money/convert';
import { dateOnly, tashkentDate } from '../common/time/tashkent';
import { DocumentView } from '../documents/document.mapper';
import { DocumentsService } from '../documents/documents.service';
import { LedgerService, Party } from '../documents/ledger.service';
import { PaymentLineInput } from '../warehouse/warehouse.dto';
import { CustomerPaymentInput, DebtAdjustmentInput, SupplierPaymentInput } from './settlements.dto';

type D = Prisma.Decimal;

/** To'lov qatori va uning qarz valyutasidagi qiymati. */
interface ConvertedPayment {
  input: PaymentLineInput;
  paid: D;
  converted: D;
}

/**
 * Hisob-kitob hujjatlari: mijozdan to'lov (FR-MIJ-04..06), qarz tuzatish (FR-MIJ-07),
 * yetkazib beruvchiga to'lov (FR-XAR-07, -08). Bekor qilish — `POST /documents/{id}/cancel`
 * (FR-MIJ-08): qarz/avans va pul teskari yoziladi.
 */
@Injectable()
export class SettlementsService {
  constructor(
    private readonly documents: DocumentsService,
    private readonly ledger: LedgerService,
  ) {}

  /**
   * Mijozdan to'lov: har qator to'lov kunidagi CBU kursi bilan qarz valyutasiga o'giriladi
   * (FR-MIJ-05), qarz eng eski nasiya savdodan boshlab kamayadi (FR-MIJ-04), ortig'i shu
   * valyutada avans bo'ladi (FR-MIJ-06).
   */
  receive(
    user: AuthUser,
    input: CustomerPaymentInput,
    idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.documents.post(user, idem, async (tx) => {
      const cid = user.companyId;
      const customer = await tx.customer.findFirst({
        where: { id: input.customerId, companyId: cid },
        select: { id: true },
      });
      if (!customer) throw validationError('customerId', 'customer not found');
      const party: Party = { customerId: customer.id };
      await this.ledger.lockBalance(tx, cid, party, input.currency);

      const now = new Date();
      const rate = await this.documents.rateFor(tx, now);
      const lines = convertPayments(input.payments, input.currency, rate);
      const total = lines.reduce((s, l) => s.add(l.converted), dec(0));
      const doc = await this.documents.createHeader(tx, user, {
        type: DocumentType.CUSTOMER_PAYMENT,
        documentDate: now,
        currency: input.currency,
        rate,
        customerId: customer.id,
        subtotal: total,
        total,
        note: input.note,
      });
      await this.documents.writePayments(tx, cid, doc.id, input.payments, 1);
      for (const l of lines) {
        await this.ledger.credit(tx, cid, doc.id, party, input.currency, l.converted, {
          conversion: conversionOf(l, input.currency, rate),
        });
      }
      await this.documents.logPost(
        tx,
        user,
        { ...doc, type: DocumentType.CUSTOMER_PAYMENT },
        input,
      );
      return doc.id;
    });
  }

  /**
   * Qarz tuzatish (FR-MIJ-07): balans qo'lda o'zgartirilmaydi — faqat shu hujjat, sababi bilan.
   * Musbat: qarz oshadi (avval avans ishlatiladi), manfiy: qarz kamayadi (ortig'i avansga).
   */
  adjust(
    user: AuthUser,
    input: DebtAdjustmentInput,
    idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.documents.post(user, idem, async (tx) => {
      const cid = user.companyId;
      if (!input.note) {
        throw new BusinessError(
          'NOTE_REQUIRED',
          'A reason (note) is required for a debt adjustment',
        );
      }
      const amount = dec(input.amount);
      if (amount.isZero()) throw validationError('amount', 'amount must not be zero');
      if (input.dueDate && amount.lt(0)) {
        throw validationError('dueDate', 'dueDate is only used when the debt increases');
      }
      if (input.dueDate && input.dueDate < tashkentDate()) {
        throw validationError('dueDate', 'dueDate cannot be in the past');
      }
      const customer = await tx.customer.findFirst({
        where: { id: input.customerId, companyId: cid },
        select: { id: true },
      });
      if (!customer) throw validationError('customerId', 'customer not found');
      const party: Party = { customerId: customer.id };
      await this.ledger.lockBalance(tx, cid, party, input.currency);

      const now = new Date();
      const rate = await this.documents.rateFor(tx, now);
      const doc = await this.documents.createHeader(tx, user, {
        type: DocumentType.DEBT_ADJUSTMENT,
        documentDate: now,
        currency: input.currency,
        rate,
        customerId: customer.id,
        subtotal: amount,
        total: amount,
        note: input.note,
      });
      if (amount.gt(0)) {
        await this.ledger.charge(tx, cid, doc.id, party, input.currency, amount, {
          dueDate: input.dueDate ? dateOnly(input.dueDate) : null,
        });
      } else {
        await this.ledger.credit(tx, cid, doc.id, party, input.currency, amount.negated());
      }
      await this.documents.logPost(tx, user, { ...doc, type: DocumentType.DEBT_ADJUSTMENT }, input);
      return doc.id;
    });
  }

  /**
   * Yetkazib beruvchiga to'lov (FR-XAR-07): qismlab, eng eski kirimdan boshlab; boshqa valyutada —
   * to'lov kunidagi kurs bilan. Qarzdan oshsa — 409 OVERPAYMENT (FR-XAR-08).
   */
  pay(
    user: AuthUser,
    input: SupplierPaymentInput,
    idem: IdempotencyRequest,
  ): Promise<DocumentView> {
    return this.documents.post(user, idem, async (tx) => {
      const cid = user.companyId;
      const supplier = await tx.supplier.findFirst({
        where: { id: input.supplierId, companyId: cid },
        select: { id: true },
      });
      if (!supplier) throw validationError('supplierId', 'supplier not found');
      const party: Party = { supplierId: supplier.id };
      const balance = await this.ledger.lockBalance(tx, cid, party, input.currency);

      const now = new Date();
      const rate = await this.documents.rateFor(tx, now);
      const lines = convertPayments(input.payments, input.currency, rate);
      const total = lines.reduce((s, l) => s.add(l.converted), dec(0));
      if (total.gt(balance.debt)) {
        throw new BusinessError(
          'OVERPAYMENT',
          `Payment ${total.toFixed(2)} ${input.currency} exceeds our debt ${balance.debt.toFixed(2)} ${input.currency}`,
          [{ currency: input.currency, debt: balance.debt.toFixed(2), amount: total.toFixed(2) }],
        );
      }
      const doc = await this.documents.createHeader(tx, user, {
        type: DocumentType.SUPPLIER_PAYMENT,
        documentDate: now,
        currency: input.currency,
        rate,
        supplierId: supplier.id,
        subtotal: total,
        total,
        note: input.note,
      });
      await this.documents.writePayments(tx, cid, doc.id, input.payments, -1);
      for (const l of lines) {
        await this.ledger.credit(tx, cid, doc.id, party, input.currency, l.converted, {
          conversion: conversionOf(l, input.currency, rate),
        });
      }
      await this.documents.logPost(
        tx,
        user,
        { ...doc, type: DocumentType.SUPPLIER_PAYMENT },
        input,
      );
      return doc.id;
    });
  }
}

/** Har to'lov qatorini qarz valyutasiga o'giradi (2 xona, HALF_UP); 0 ga yaxlitlansa — 400. */
export function convertPayments(
  payments: PaymentLineInput[],
  currency: Currency,
  rate: D,
): ConvertedPayment[] {
  return payments.map((p, i) => {
    const paid = dec(p.amount);
    if (paid.lte(0)) throw validationError(`payments.${i}.amount`, 'amount must be positive');
    const converted = roundMoney(convertAmount(paid, p.currency, currency, rate));
    if (converted.lte(0)) {
      throw validationError(`payments.${i}.amount`, 'amount is too small after conversion');
    }
    return { input: p, paid, converted };
  });
}

function conversionOf(l: ConvertedPayment, currency: Currency, rate: D) {
  return l.input.currency === currency
    ? undefined
    : { paidCurrency: l.input.currency, paidAmount: l.paid, rate };
}
