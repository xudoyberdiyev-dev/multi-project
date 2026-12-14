import { createHash, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export const RESET_CODE_STORE = Symbol('RESET_CODE_STORE');

/** FR-TIZ-02: kod 5 daqiqa amal qiladi (Sprint 1 da 10 daqiqa edi). */
export const RESET_CODE_TTL_MS = 5 * 60 * 1000;
export const RESET_CODE_MAX_ATTEMPTS = 5;

export type ResetCodeCheck = 'ok' | 'invalid';

/**
 * Parolni tiklash kodlari ombori. Sprint 5 dan boshlab doimiy: `PasswordResetCode` jadvali
 * (`PrismaResetCodeStore`). Xotiradagi implementatsiya unit testlar uchun qoldi.
 */
export interface ResetCodeStore {
  /** Telefon uchun yangi kod saqlaydi (eski kod bekor bo'ladi). */
  save(phone: string, code: string): Promise<void>;
  /**
   * Kodni tekshiradi. Muvaffaqiyatda kod o'chiriladi (bir martalik).
   * Muddati o'tgan, topilmagan yoki urinishlar tugagan bo'lsa — `invalid`.
   */
  verify(phone: string, code: string): Promise<ResetCodeCheck>;
  /** Faqat NODE_ENV=test: testlar SMS'siz kodni olishi uchun. */
  peekForTesting(phone: string): string | undefined;
}

interface Entry {
  codeHash: Buffer;
  expiresAt: number;
  attempts: number;
}

const hash = (code: string): Buffer => createHash('sha256').update(code).digest();

/** Xotiradagi ombor (bitta instans; unit testlar va tashqi bazasiz ishlatish uchun). */
@Injectable()
export class InMemoryResetCodeStore implements ResetCodeStore {
  private readonly entries = new Map<string, Entry>();
  /** Ochiq kodlar faqat test muhitida saqlanadi. */
  private readonly testCodes = new Map<string, string>();

  constructor(private readonly now: () => number = Date.now) {}

  save(phone: string, code: string): Promise<void> {
    this.sweep();
    this.entries.set(phone, {
      codeHash: hash(code),
      expiresAt: this.now() + RESET_CODE_TTL_MS,
      attempts: 0,
    });
    if (process.env.NODE_ENV === 'test') this.testCodes.set(phone, code);
    return Promise.resolve();
  }

  verify(phone: string, code: string): Promise<ResetCodeCheck> {
    const entry = this.entries.get(phone);
    if (!entry) return Promise.resolve('invalid');
    if (entry.expiresAt <= this.now() || entry.attempts >= RESET_CODE_MAX_ATTEMPTS) {
      this.delete(phone);
      return Promise.resolve('invalid');
    }
    entry.attempts += 1;
    if (!timingSafeEqual(entry.codeHash, hash(code))) {
      if (entry.attempts >= RESET_CODE_MAX_ATTEMPTS) this.delete(phone);
      return Promise.resolve('invalid');
    }
    this.delete(phone);
    return Promise.resolve('ok');
  }

  peekForTesting(phone: string): string | undefined {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('peekForTesting is only available when NODE_ENV=test');
    }
    return this.entries.has(phone) ? this.testCodes.get(phone) : undefined;
  }

  private delete(phone: string): void {
    this.entries.delete(phone);
    this.testCodes.delete(phone);
  }

  /** Muddati o'tgan yozuvlarni tozalaydi (xotira o'smasligi uchun). */
  private sweep(): void {
    const now = this.now();
    for (const [phone, e] of this.entries) {
      if (e.expiresAt <= now) this.delete(phone);
    }
  }
}

const hashHex = (code: string): string => hash(code).toString('hex');

/**
 * Doimiy ombor (Sprint 5): `PasswordResetCode` jadvali, kod faqat SHA-256 xeshi bilan.
 * Bir nechta instans va qayta ishga tushishda ham ishlaydi. Urinishlar atomar hisoblanadi
 * (`UPDATE ... RETURNING`), to'g'ri kod bir martalik (`DELETE` faqat bitta so'rovda o'tadi).
 */
@Injectable()
export class PrismaResetCodeStore implements ResetCodeStore {
  /** Ochiq kodlar faqat test muhitida, faqat xotirada (bazaga yozilmaydi). */
  private readonly testCodes = new Map<string, string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly now: () => number = Date.now,
  ) {}

  async save(phone: string, code: string): Promise<void> {
    const now = new Date(this.now());
    const expiresAt = new Date(now.getTime() + RESET_CODE_TTL_MS);
    await this.prisma.$transaction([
      this.prisma.passwordResetCode.deleteMany({ where: { expiresAt: { lte: now } } }),
      this.prisma.passwordResetCode.upsert({
        where: { phone },
        create: { phone, codeHash: hashHex(code), expiresAt, createdAt: now },
        update: { codeHash: hashHex(code), attempts: 0, expiresAt, createdAt: now },
      }),
    ]);
    if (process.env.NODE_ENV === 'test') this.testCodes.set(phone, code);
  }

  async verify(phone: string, code: string): Promise<ResetCodeCheck> {
    const now = new Date(this.now());
    const rows = await this.prisma.$queryRaw<{ codeHash: string; attempts: number }[]>`
      UPDATE "PasswordResetCode" SET attempts = attempts + 1
      WHERE phone = ${phone} AND "expiresAt" > ${now} AND attempts < ${RESET_CODE_MAX_ATTEMPTS}
      RETURNING "codeHash", attempts`;
    const row = rows[0];
    if (!row) {
      await this.forget(phone);
      return 'invalid';
    }
    const ok = timingSafeEqual(Buffer.from(row.codeHash, 'hex'), hash(code));
    if (!ok) {
      if (row.attempts >= RESET_CODE_MAX_ATTEMPTS) await this.forget(phone);
      return 'invalid';
    }
    // Bir xil kod bilan parallel tasdiqlashdan faqat bittasi o'tadi.
    const deleted = await this.prisma.passwordResetCode.deleteMany({
      where: { phone, codeHash: row.codeHash },
    });
    this.testCodes.delete(phone);
    return deleted.count === 1 ? 'ok' : 'invalid';
  }

  peekForTesting(phone: string): string | undefined {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('peekForTesting is only available when NODE_ENV=test');
    }
    return this.testCodes.get(phone);
  }

  private async forget(phone: string): Promise<void> {
    await this.prisma.passwordResetCode.deleteMany({ where: { phone } });
    this.testCodes.delete(phone);
  }
}
