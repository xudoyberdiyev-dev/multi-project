import { HttpErrorCode } from './error-codes';

export interface FieldError {
  field: string;
  message: string;
}

/** 400/401/403/404 kabi umumiy xatolar uchun. */
export class ApiError extends Error {
  constructor(
    public readonly code: HttpErrorCode,
    public readonly detail?: string,
    public readonly errors?: FieldError[],
  ) {
    super(detail ?? code);
    this.name = 'ApiError';
  }
}

export const validationError = (field: string, message: string): ApiError =>
  new ApiError('VALIDATION', message, [{ field, message }]);

export const notFound = (detail?: string): ApiError => new ApiError('NOT_FOUND', detail);

export const unauthenticated = (detail?: string): ApiError =>
  new ApiError('UNAUTHENTICATED', detail);
