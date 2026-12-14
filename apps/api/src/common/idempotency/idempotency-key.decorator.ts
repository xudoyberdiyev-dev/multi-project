import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { ApiError } from '../errors/api-errors';
import { requestHash } from './request-hash';

export const IDEMPOTENCY_HEADER = 'Idempotency-Key';
const MAX_KEY_LENGTH = 255;

/**
 * Hujjat yaratuvchi so'rovning idempotency konteksti: kalit, metod, yo'l shabloni va
 * so'rov (tana + yo'l parametrlari) xeshi. Kalit endpointga bog'lanadi (Sprint 3).
 */
export interface IdempotencyRequest {
  key: string;
  method: string;
  /** Express yo'l shabloni, masalan `/api/v1/documents/:id/cancel`. */
  route: string;
  requestHash: string;
}

/** `Idempotency-Key` sarlavhasi majburiy (ADR-019 qoida 5); bo'lmasa — 400. */
export const IdempotencyKey = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): IdempotencyRequest => {
    const req = ctx.switchToHttp().getRequest<Request>();
    const raw = req.headers[IDEMPOTENCY_HEADER.toLowerCase()];
    const value = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? '';
    if (!value || value.length > MAX_KEY_LENGTH) {
      const message = value
        ? `${IDEMPOTENCY_HEADER} must be at most ${MAX_KEY_LENGTH} characters`
        : `${IDEMPOTENCY_HEADER} header is required`;
      throw new ApiError('VALIDATION', message, [{ field: IDEMPOTENCY_HEADER, message }]);
    }
    const routePath = (req.route as { path?: unknown } | undefined)?.path;
    return {
      key: value,
      method: req.method.toUpperCase(),
      route: typeof routePath === 'string' ? routePath : req.path,
      requestHash: requestHash({ params: req.params ?? {}, body: req.body as unknown }),
    };
  },
);
