import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { ApiError, FieldError } from './api-errors';
import { BusinessError } from './business-error';
import {
  BUSINESS_ERRORS,
  BusinessErrorCode,
  HTTP_ERRORS,
  HttpErrorCode,
  problemType,
} from './error-codes';

export interface Problem {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  errors?: FieldError[] | Record<string, unknown>[];
}

const STATUS_TO_CODE: Record<number, HttpErrorCode> = {
  400: 'VALIDATION',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
};

function httpProblem(code: HttpErrorCode, detail?: string, errors?: FieldError[]): Problem {
  const { status, title } = HTTP_ERRORS[code];
  return {
    type: problemType(code),
    title,
    status,
    code,
    ...(detail ? { detail } : {}),
    ...(errors && errors.length ? { errors } : {}),
  };
}

export function businessProblem(
  code: BusinessErrorCode,
  detail?: string,
  errors?: Record<string, unknown>[],
): Problem {
  return {
    type: problemType(code),
    title: BUSINESS_ERRORS[code],
    status: 409,
    code,
    ...(detail ? { detail } : {}),
    ...(errors && errors.length ? { errors } : {}),
  };
}

/** Prisma P2002 (unique) ni biznes kodiga moslaydi. Aniq tekshiruvlar asosiy yo'l, bu — zaxira. */
function uniqueViolationCode(err: Prisma.PrismaClientKnownRequestError): BusinessErrorCode {
  const target = err.meta?.target;
  const fields = Array.isArray(target) ? target.map(String) : [String(target ?? '')];
  if (fields.some((f) => f.includes('article'))) return 'ARTICLE_TAKEN';
  if (fields.some((f) => f.includes('code'))) return 'BARCODE_TAKEN';
  return 'NAME_TAKEN';
}

/** Barcha xatolarni RFC 9457 application/problem+json ko'rinishiga keltiradi. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const problem = this.toProblem(exception);
    res.status(problem.status).type('application/problem+json').send(JSON.stringify(problem));
  }

  private toProblem(exception: unknown): Problem {
    if (exception instanceof BusinessError) {
      return businessProblem(exception.code, exception.detail, exception.errors);
    }
    if (exception instanceof ApiError) {
      return httpProblem(exception.code, exception.detail, exception.errors);
    }
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return businessProblem(uniqueViolationCode(exception));
      }
      if (exception.code === 'P2025') {
        return httpProblem('NOT_FOUND');
      }
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      // Multer chegarasi (LIMIT_FILE_SIZE) — biznes kodi FILE_TOO_LARGE (sprint-5.md).
      if (status === 413 && exception.message === 'File too large') {
        return businessProblem('FILE_TOO_LARGE');
      }
      const code = STATUS_TO_CODE[status];
      if (code) {
        // Nest/Express ichki xabarlari (masalan, buzilgan JSON) — faqat 4xx uchun detail.
        const body = exception.getResponse();
        const message =
          typeof body === 'object' && body !== null && 'message' in body
            ? (body as { message: unknown }).message
            : undefined;
        const detail = typeof message === 'string' ? message : undefined;
        return httpProblem(code, detail);
      }
      if (status < 500) {
        return {
          type: 'about:blank',
          title: exception.message,
          status,
          code: `HTTP_${status}`,
        };
      }
    }
    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    return httpProblem('INTERNAL');
  }
}
