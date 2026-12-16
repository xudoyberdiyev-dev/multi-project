/**
 * Idempotency-Key (ADR-019 qoida 5, NFR-09): har yuborish urinishiga bitta kalit. Internet uzilib
 * "Qayta yuborish" bosilganda ma'lumot o'zgarmagan bo'lsa — o'sha kalit qayta ishlatiladi (server
 * ikkinchi hujjat yaratmaydi); ma'lumot o'zgarsa yoki muvaffaqiyatli yuborilsa — yangi kalit.
 */
export interface IdempotencyKeeper {
  /** `payload` uchun kalit: oldingi urinish bilan bir xil bo'lsa — o'sha kalit. */
  keyFor(payload: unknown): string;
  /** Muvaffaqiyatdan keyin: keyingi yuborish yangi hujjat. */
  reset(): void;
}

export function newKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function createIdempotencyKeeper(generate: () => string = newKey): IdempotencyKeeper {
  let lastPayload: string | null = null;
  let lastKey: string | null = null;
  return {
    keyFor(payload) {
      const serialized = JSON.stringify(payload);
      if (lastKey === null || serialized !== lastPayload) {
        lastKey = generate();
        lastPayload = serialized;
      }
      return lastKey;
    },
    reset() {
      lastKey = null;
      lastPayload = null;
    },
  };
}
