import { BUSINESS_ERRORS, BusinessErrorCode } from './error-codes';

/** Biznes qoidasi rad etganda tashlanadi → 409 application/problem+json (ADR-019). */
export class BusinessError extends Error {
  constructor(
    public readonly code: BusinessErrorCode,
    public readonly detail?: string,
    /** Ixtiyoriy tafsilotlar, masalan STOCK_INSUFFICIENT uchun qatorlar ro'yxati. */
    public readonly errors?: Record<string, unknown>[],
  ) {
    super(detail ?? BUSINESS_ERRORS[code]);
    this.name = 'BusinessError';
  }
}
