import { Injectable } from '@nestjs/common';

export const IDEMPOTENCY_STORE = Symbol('IDEMPOTENCY_STORE');

/** ADR-019 qoida 5: kalit 24 soat saqlanadi. */
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * `Idempotency-Key` → yaratilgan hujjat id si.
 *
 * Sxemada bu uchun jadval yo'q, shuning uchun hozir xotirada (bitta instans uchun, qayta ishga
 * tushganda yo'qoladi). Egasi qarori kerak: doimiy jadval (masalan `IdempotencyKey`).
 */
export interface IdempotencyStore {
  get(key: string): Promise<string | null>;
  put(key: string, documentId: string): Promise<void>;
}

interface Entry {
  documentId: string;
  expiresAt: number;
}

@Injectable()
export class InMemoryIdempotencyStore implements IdempotencyStore {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly ttlMs: number = IDEMPOTENCY_TTL_MS,
  ) {}

  get(key: string): Promise<string | null> {
    const entry = this.entries.get(key);
    if (!entry) return Promise.resolve(null);
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return Promise.resolve(null);
    }
    return Promise.resolve(entry.documentId);
  }

  put(key: string, documentId: string): Promise<void> {
    this.sweep();
    this.entries.set(key, { documentId, expiresAt: this.now() + this.ttlMs });
    return Promise.resolve();
  }

  /** Muddati o'tganlarni tozalaydi (xotira o'smasligi uchun). */
  private sweep(): void {
    const now = this.now();
    for (const [k, e] of this.entries) if (e.expiresAt <= now) this.entries.delete(k);
  }
}
