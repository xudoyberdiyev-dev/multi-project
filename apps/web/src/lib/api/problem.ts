/**
 * RFC 9457 `application/problem+json` xatolari (ADR-019 qoida 4).
 * Server: `{type, title, status, code, detail?, errors?}`; biznes qoidasi — 409 va aniq `code`.
 */

export interface FieldError {
  field: string;
  message: string;
}

export interface ProblemBody {
  type?: string;
  title?: string;
  status?: number;
  code?: string;
  detail?: string;
  errors?: Array<Record<string, unknown>>;
}

/** Tarmoqqa yetib bo'lmadi (internet yo'q, server o'chiq). */
export const NETWORK_ERROR = 'NETWORK';

export class ApiProblem extends Error {
  readonly status: number;
  readonly code: string;
  readonly title: string;
  readonly detail?: string;
  readonly errors: Array<Record<string, unknown>>;

  constructor(body: ProblemBody & { status: number; code: string }) {
    super(body.detail ?? body.title ?? body.code);
    this.name = 'ApiProblem';
    this.status = body.status;
    this.code = body.code;
    this.title = body.title ?? body.code;
    this.detail = body.detail;
    this.errors = Array.isArray(body.errors) ? body.errors : [];
  }

  get isBusiness(): boolean {
    return this.status === 409;
  }

  get isNetwork(): boolean {
    return this.code === NETWORK_ERROR;
  }

  /** VALIDATION xatolaridagi maydonlar. */
  get fieldErrors(): FieldError[] {
    return this.errors.filter(
      (e): e is Record<string, unknown> & FieldError =>
        typeof e.field === 'string' && typeof e.message === 'string',
    );
  }
}

const STATUS_CODES: Record<number, string> = {
  400: 'VALIDATION',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  429: 'TOO_MANY_REQUESTS',
};

function codeForStatus(status: number): string {
  return STATUS_CODES[status] ?? (status >= 500 ? 'INTERNAL' : `HTTP_${status}`);
}

/** Har qanday javob tanasini (JSON yoki yo'q) ApiProblem ga keltiradi. */
export function toProblem(status: number, body: unknown): ApiProblem {
  if (body && typeof body === 'object') {
    const b = body as ProblemBody;
    const code = typeof b.code === 'string' && b.code ? b.code : codeForStatus(status);
    return new ApiProblem({
      ...b,
      status: typeof b.status === 'number' ? b.status : status,
      code,
      title: typeof b.title === 'string' ? b.title : undefined,
      detail: typeof b.detail === 'string' ? b.detail : undefined,
    });
  }
  return new ApiProblem({ status, code: codeForStatus(status) });
}

export async function parseProblem(res: Response): Promise<ApiProblem> {
  let body: unknown = null;
  const type = res.headers.get('content-type') ?? '';
  if (type.includes('json')) {
    try {
      body = await res.json();
    } catch {
      body = null;
    }
  }
  return toProblem(res.status, body);
}

export function networkProblem(cause?: unknown): ApiProblem {
  const p = new ApiProblem({ status: 0, code: NETWORK_ERROR });
  if (cause instanceof Error) p.cause = cause;
  return p;
}

export function isApiProblem(e: unknown): e is ApiProblem {
  return e instanceof ApiProblem;
}

type Translate = (key: string, params?: Record<string, string | number>) => string;
type Has = (key: string) => boolean;

/**
 * Foydalanuvchiga ko'rsatiladigan matn: avval `errors.<CODE>` tarjimasi, keyin server `title`,
 * oxirida umumiy xabar. `errors[]` bor kodlar (STOCK_INSUFFICIENT, VALIDATION, RETURN_EXCEEDS_SALE,
 * PACK_OPEN_*, OVERPAYMENT, HAS_DEPENDENT_DOCUMENTS, …) uchun tafsilot satrlari qo'shiladi.
 */
export function problemMessage(
  error: unknown,
  t: Translate,
  has: Has,
  describeProduct?: (productId: string) => string | undefined,
): { message: string; details: string[] } {
  if (!isApiProblem(error)) {
    return { message: t('errors.UNKNOWN'), details: [] };
  }
  const key = `errors.${error.code}`;
  const message = has(key)
    ? t(key)
    : error.isBusiness && error.title
      ? error.title
      : t('errors.UNKNOWN');
  const details: string[] = [];

  if (error.code === 'STOCK_INSUFFICIENT') {
    for (const e of error.errors) {
      const productId = typeof e.productId === 'string' ? e.productId : '';
      details.push(
        t('errors.stockLine', {
          product: (productId && describeProduct?.(productId)) || productId.slice(0, 8),
          size: typeof e.size === 'string' && e.size ? e.size : '—',
          requested: String(e.requested ?? '?'),
          available: String(e.available ?? '?'),
        }),
      );
    }
  } else if (error.code === 'VALIDATION') {
    for (const f of error.fieldErrors) details.push(`${f.field}: ${f.message}`);
    if (!details.length && error.detail) details.push(error.detail);
  } else if (error.code === 'RETURN_EXCEEDS_SALE') {
    for (const e of error.errors) {
      details.push(
        t('errors.returnLine', {
          line: typeof e.lineIndex === 'number' ? e.lineIndex + 1 : '?',
          size: typeof e.size === 'string' && e.size ? e.size : '—',
          requested: String(e.requested ?? '?'),
          available: String(e.available ?? '?'),
        }),
      );
    }
  } else if (error.code === 'PACK_OPEN_REQUIRED' || error.code === 'PACK_OPEN_FORBIDDEN') {
    for (const e of error.errors) {
      const productId = typeof e.productId === 'string' ? e.productId : '';
      details.push(
        t('errors.packOpenLine', {
          product: (productId && describeProduct?.(productId)) || productId.slice(0, 8),
          packs: String(e.packs ?? '?'),
        }),
      );
    }
  } else if (error.code === 'OVERPAYMENT') {
    for (const e of error.errors) {
      if (typeof e.debt === 'string') {
        details.push(
          t('errors.overpaymentLine', {
            debt: e.debt,
            amount: String(e.amount ?? '?'),
            currency: String(e.currency ?? ''),
          }),
        );
      }
    }
  } else if (error.code === 'HAS_DEPENDENT_DOCUMENTS') {
    for (const e of error.errors) {
      if (typeof e.number === 'string' || typeof e.number === 'number') {
        details.push(t('errors.dependentLine', { number: String(e.number) }));
      }
    }
  } else if (
    error.code === 'TRANSFER_FORM_INVALID' ||
    error.code === 'HALF_PACK_INVALID' ||
    error.code === 'PRICE_MISMATCH'
  ) {
    for (const e of error.errors) {
      if (typeof e.lineIndex === 'number') {
        details.push(t('errors.lineIndex', { line: e.lineIndex + 1 }));
      }
    }
  }
  return { message, details };
}
