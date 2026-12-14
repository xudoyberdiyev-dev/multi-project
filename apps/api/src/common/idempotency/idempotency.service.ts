import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../auth/auth-user';
import { BusinessError } from '../errors/business-error';
import { uuidv7 } from '../ids/uuid7';
import { IdempotencyRequest } from './idempotency-key.decorator';

type Tx = Prisma.TransactionClient;

/** ADR-019 qoida 5: kalit 24 soat saqlanadi. */
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

/** Saqlangan javob: shu kalit bilan avval muvaffaqiyatli bajarilgan so'rov natijasi. */
export interface StoredResponse {
  status: number;
  body: unknown;
}

/** Tranzaksiya ichida kalit allaqachon bajarilgani aniqlansa tashlanadi (tranzaksiya bekor). */
export class IdempotentReplay extends Error {
  constructor(public readonly response: StoredResponse) {
    super('Idempotent replay');
    this.name = 'IdempotentReplay';
  }
}

interface RecordRow {
  requestHash: string;
  responseStatus: number;
  responseBody: unknown;
}

/**
 * Doimiy Idempotency-Key ombori (`IdempotencyRecord`, Sprint 3).
 *
 * Kalit doirasi: kompaniya + foydalanuvchi + kalit + metod + yo'l (endpoint). Algoritm:
 *  1. `lookup` — tranzaksiyadan oldin tezkor tekshiruv: tugallangan yozuv bo'lsa javob qaytadi.
 *  2. `claim` — hujjat tranzaksiyasining BIRINCHI qadami: `INSERT ... ON CONFLICT`. Bir xil
 *     kalitli parallel so'rov shu unique indeksda birinchisi tugashini kutadi; birinchisi
 *     commit qilsa — ikkinchisi saqlangan javobni oladi, rollback qilsa — o'zi davom etadi.
 *  3. `complete` — hujjat bilan bitta tranzaksiyada javobni yozadi (crash → ikkalasi ham yo'q).
 * Xuddi shu kalit + endpoint, lekin boshqa so'rov tanasi → 409 IDEMPOTENCY_KEY_REUSED.
 * Muddati o'tgan yozuv qayta egallanadi; `purgeExpired` ularni o'chiradi.
 */
@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  /** Joriy vaqt (testlarda almashtirish mumkin). */
  protected now(): Date {
    return new Date();
  }

  /** Tugallangan, muddati o'tmagan yozuv bo'lsa — saqlangan javob; aks holda null. */
  async lookup(user: AuthUser, req: IdempotencyRequest): Promise<StoredResponse | null> {
    const row = await this.prisma.idempotencyRecord.findUnique({
      where: { companyId_userId_key_method_route: this.scope(user, req) },
      select: { requestHash: true, responseStatus: true, responseBody: true, expiresAt: true },
    });
    if (!row || row.expiresAt <= this.now() || row.responseStatus === 0) return null;
    return this.replayOf(row, req);
  }

  /**
   * Kalitni tranzaksiya ichida egallaydi. Kalit boshqa (commit qilingan) so'rovga tegishli
   * bo'lsa — `IdempotentReplay` yoki 409 IDEMPOTENCY_KEY_REUSED tashlanadi.
   */
  async claim(tx: Tx, user: AuthUser, req: IdempotencyRequest): Promise<void> {
    const now = this.now();
    const expiresAt = new Date(now.getTime() + IDEMPOTENCY_TTL_MS);
    const claimed = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO "IdempotencyRecord"
        (id, "companyId", "userId", key, method, route, "requestHash", "responseStatus",
         "createdAt", "expiresAt")
      VALUES (${uuidv7()}::uuid, ${user.companyId}::uuid, ${user.userId}::uuid, ${req.key},
              ${req.method}, ${req.route}, ${req.requestHash}, 0, ${now}, ${expiresAt})
      ON CONFLICT ("companyId", "userId", key, method, route) DO UPDATE
        SET "requestHash" = EXCLUDED."requestHash", "responseStatus" = 0,
            "responseBody" = NULL, "documentId" = NULL,
            "createdAt" = EXCLUDED."createdAt", "expiresAt" = EXCLUDED."expiresAt"
        WHERE "IdempotencyRecord"."expiresAt" <= ${now}
      RETURNING id`;
    if (claimed.length) return;

    // Kalit band: boshqa so'rov uni commit qilgan (INSERT o'shaning tugashini kutgan).
    const row = await tx.idempotencyRecord.findUnique({
      where: { companyId_userId_key_method_route: this.scope(user, req) },
      select: { requestHash: true, responseStatus: true, responseBody: true },
    });
    if (!row) throw new Error('Idempotency record vanished during claim');
    throw new IdempotentReplay(this.replayOf(row, req));
  }

  /** Javobni hujjat bilan bitta tranzaksiyada saqlaydi. */
  async complete(
    tx: Tx,
    user: AuthUser,
    req: IdempotencyRequest,
    response: StoredResponse & { documentId: string | null },
  ): Promise<void> {
    await tx.idempotencyRecord.update({
      where: { companyId_userId_key_method_route: this.scope(user, req) },
      data: {
        responseStatus: response.status,
        responseBody: JSON.parse(JSON.stringify(response.body)) as Prisma.InputJsonValue,
        documentId: response.documentId,
      },
    });
  }

  /**
   * To'liq oqim: `lookup` → tranzaksiya (`claim` → `work` → `complete`). `work` natijasi va
   * hujjat id si saqlanadi; xato bo'lsa hech narsa saqlanmaydi (kalit qayta ishlatilishi mumkin).
   */
  async execute<T>(
    user: AuthUser,
    req: IdempotencyRequest,
    transaction: <R>(fn: (tx: Tx) => Promise<R>) => Promise<R>,
    work: (tx: Tx) => Promise<{ documentId: string; body: T }>,
    status = 201,
  ): Promise<T> {
    const stored = await this.lookup(user, req);
    if (stored) return stored.body as T;
    try {
      return await transaction(async (tx) => {
        await this.claim(tx, user, req);
        const result = await work(tx);
        await this.complete(tx, user, req, {
          status,
          body: result.body,
          documentId: result.documentId,
        });
        return result.body;
      });
    } catch (err) {
      if (err instanceof IdempotentReplay) return err.response.body as T;
      throw err;
    }
  }

  /** Muddati o'tgan yozuvlarni o'chiradi; o'chirilganlar soni. */
  async purgeExpired(): Promise<number> {
    const res = await this.prisma.idempotencyRecord.deleteMany({
      where: { expiresAt: { lte: this.now() } },
    });
    return res.count;
  }

  private scope(user: AuthUser, req: IdempotencyRequest) {
    return {
      companyId: user.companyId,
      userId: user.userId,
      key: req.key,
      method: req.method,
      route: req.route,
    };
  }

  private replayOf(row: RecordRow, req: IdempotencyRequest): StoredResponse {
    if (row.requestHash !== req.requestHash) {
      throw new BusinessError(
        'IDEMPOTENCY_KEY_REUSED',
        'This Idempotency-Key was already used for a different request to this endpoint',
      );
    }
    return { status: row.responseStatus, body: row.responseBody };
  }
}
