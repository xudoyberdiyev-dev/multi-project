import { Injectable } from '@nestjs/common';
import { DocumentType, Prisma } from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { IdempotencyRequest } from '../common/idempotency/idempotency-key.decorator';
import { validationError } from '../common/errors/api-errors';
import { DocumentView } from '../documents/document.mapper';
import { DocumentsService } from '../documents/documents.service';
import { ExpenseInput } from './warehouse.dto';
import { checkPayments } from './warehouse.helpers';

type Tx = Prisma.TransactionClient;

/**
 * Tovarga oid xarajat (FR-XAR-06): yo'l haqi va h.k., kirimga bog'lanishi mumkin.
 * Partiya tannarxiga QO'SHILMAYDI — faqat xarajat hisobotida ko'rinadi. To'lovlar kassadan chiqim.
 */
@Injectable()
export class ExpensesService {
  constructor(private readonly documents: DocumentsService) {}

  create(user: AuthUser, input: ExpenseInput, idem: IdempotencyRequest): Promise<DocumentView> {
    return this.documents.post(user, idem, (tx) => this.post(tx, user, input));
  }

  private async post(tx: Tx, user: AuthUser, input: ExpenseInput): Promise<string> {
    const cid = user.companyId;
    const total = new Prisma.Decimal(input.total);
    if (total.lte(0)) throw validationError('total', 'total must be positive');
    if (input.relatedDocId) {
      const related = await tx.document.findFirst({
        where: { id: input.relatedDocId, companyId: cid },
        select: { type: true },
      });
      if (!related || related.type !== DocumentType.PURCHASE) {
        throw validationError('relatedDocId', 'relatedDocId must be a purchase document');
      }
    }
    const payments = input.payments ?? [];
    checkPayments(payments, input.currency, total);

    const now = new Date();
    const rate = await this.documents.rateFor(tx, now);
    const doc = await this.documents.createHeader(tx, user, {
      type: DocumentType.EXPENSE,
      documentDate: now,
      currency: input.currency,
      rate,
      subtotal: total,
      total,
      expenseKind: input.expenseKind,
      relatedDocId: input.relatedDocId ?? null,
      note: input.note,
    });
    await this.documents.writePayments(tx, cid, doc.id, payments, -1);
    await this.documents.logPost(tx, user, { ...doc, type: DocumentType.EXPENSE }, input);
    return doc.id;
  }
}
