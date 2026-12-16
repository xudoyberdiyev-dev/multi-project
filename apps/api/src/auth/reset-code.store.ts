import { createHash, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';

export const RESET_CODE_STORE = Symbol('RESET_CODE_STORE');

export const RESET_CODE_TTL_MS = 10 * 60 * 1000;
export const RESET_CODE_MAX_ATTEMPTS = 5;

export type ResetCodeCheck = 'ok' | 'invalid';

/**
 * Parolni tiklash kodlari ombori. Sxemada kodlar uchun jadval yo'q, shuning uchun Sprint 1 da
 * xotirada saqlanadi (bitta instans uchun). Doimiy ombor (Redis/DB) — Sprint 5.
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
