import { Inject, Injectable } from '@nestjs/common';
import { AuthUser } from '../auth/auth-user';
import { IDEMPOTENCY_STORE, IdempotencyStore } from './idempotency.store';

/**
 * Hujjat yaratuvchi POST'lar uchun (ADR-019 qoida 5): bir xil kalit + bir xil foydalanuvchi →
 * birinchi so'rovda yaratilgan hujjat qaytadi, ikkinchisi yaratilmaydi.
 * Kalit doirasi: companyId + userId + kalit.
 */
@Injectable()
export class IdempotencyService {
  /** Bir vaqtda kelgan bir xil kalitli so'rovlar birinchisining natijasini kutadi. */
  private readonly inFlight = new Map<string, Promise<string>>();

  constructor(@Inject(IDEMPOTENCY_STORE) private readonly store: IdempotencyStore) {}

  /**
   * `create` hujjat id sini qaytaradi. Kalit avval ishlatilgan bo'lsa `create` chaqirilmaydi.
   * Xato bo'lsa kalit saqlanmaydi (qayta urinish mumkin).
   */
  async run(user: AuthUser, key: string, create: () => Promise<string>): Promise<string> {
    const scoped = `${user.companyId}:${user.userId}:${key}`;
    const pending = this.inFlight.get(scoped);
    if (pending) return pending;

    const existing = await this.store.get(scoped);
    if (existing) return existing;

    const again = this.inFlight.get(scoped);
    if (again) return again;

    const promise = (async () => {
      const documentId = await create();
      await this.store.put(scoped, documentId);
      return documentId;
    })();
    this.inFlight.set(scoped, promise);
    try {
      return await promise;
    } finally {
      this.inFlight.delete(scoped);
    }
  }
}
