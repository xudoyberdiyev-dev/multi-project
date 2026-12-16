import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { ApiError } from '../errors/api-errors';

export const IDEMPOTENCY_HEADER = 'Idempotency-Key';
const MAX_KEY_LENGTH = 255;

/** `Idempotency-Key` sarlavhasi majburiy (ADR-019 qoida 5); bo'lmasa — 400. */
export const IdempotencyKey = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<Request>();
  const raw = req.headers[IDEMPOTENCY_HEADER.toLowerCase()];
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? '';
  if (!value || value.length > MAX_KEY_LENGTH) {
    const message = value
      ? `${IDEMPOTENCY_HEADER} must be at most ${MAX_KEY_LENGTH} characters`
      : `${IDEMPOTENCY_HEADER} header is required`;
    throw new ApiError('VALIDATION', message, [{ field: IDEMPOTENCY_HEADER, message }]);
  }
  return value;
});
