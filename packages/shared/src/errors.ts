export type ErrorCode =
  | 'BAD_REQUEST'
  | 'VALIDATION_FAILED'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'PAYMENT_REQUIRED'
  | 'UNPROCESSABLE'
  | 'UPSTREAM_UNAVAILABLE'
  | 'INTERNAL';

const STATUS: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  VALIDATION_FAILED: 422,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  PAYMENT_REQUIRED: 402,
  UNPROCESSABLE: 422,
  UPSTREAM_UNAVAILABLE: 503,
  INTERNAL: 500,
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.code = code;
    this.status = STATUS[code];
    this.details = details;
  }
}

export const badRequest = (msg: string, details?: unknown) => new AppError('BAD_REQUEST', msg, details);
export const notFound = (what = 'Resource') => new AppError('NOT_FOUND', `${what} not found`);
export const forbidden = (msg = 'You do not have access to this resource') => new AppError('FORBIDDEN', msg);
export const unauthenticated = (msg = 'Authentication required') => new AppError('UNAUTHENTICATED', msg);
export const conflict = (msg: string, details?: unknown) => new AppError('CONFLICT', msg, details);
export const validationFailed = (details: unknown, msg = 'Some information is missing or invalid') =>
  new AppError('VALIDATION_FAILED', msg, details);

/** The single error envelope every service (and the gateway) returns. */
export interface ErrorEnvelope {
  error: { code: ErrorCode | string; message: string; details?: unknown; requestId?: string };
}
