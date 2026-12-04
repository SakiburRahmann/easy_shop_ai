/**
 * Uniform HTTP response envelope + error helpers.
 *
 * Every success response is `{ data: T }` (lists: `{ data: { items, nextCursor, total } }`).
 * Every error response is `{ error: { code, message, details? } }` with stable string codes
 * so web/mobile clients can switch on `error.code` without parsing messages.
 */
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

export type Paginated<T> = {
  items: T[];
  nextCursor: string | null;
  total: number;
};

export type ErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'unprocessable'
  | 'rate_limited'
  | 'internal';

export class HttpError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: unknown;

  constructor(status: number, code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (msg: string, details?: unknown) =>
  new HttpError(400, 'bad_request', msg, details);
export const unauthorized = (msg = 'Authentication required') =>
  new HttpError(401, 'unauthorized', msg);
export const forbidden = (msg = 'You do not have access to this resource') =>
  new HttpError(403, 'forbidden', msg);
export const notFound = (msg = 'Resource not found') =>
  new HttpError(404, 'not_found', msg);
export const conflict = (msg: string, details?: unknown) =>
  new HttpError(409, 'conflict', msg, details);
export const unprocessable = (msg: string, details?: unknown) =>
  new HttpError(422, 'unprocessable', msg, details);

/** Wrap any payload in the success envelope. */
export function ok<T>(c: Context, data: T, status: ContentfulStatusCode = 200): Response {
  return c.json({ data }, status);
}

/** Wrap a paginated list in the success envelope. */
export function okPage<T>(c: Context, items: T[], nextCursor: string | null, total: number): Response {
  const page: Paginated<T> = { items, nextCursor, total };
  return c.json({ data: page });
}

/** Convert any thrown value into the error envelope response. */
export function errorResponse(c: Context, err: unknown): Response {
  if (err instanceof HttpError) {
    return c.json(
      { error: { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) } },
      err.status as 400,
    );
  }
  // Unexpected failure — log server-side, return a generic message.
  console.error('Unhandled API error:', err);
  return c.json({ error: { code: 'internal', message: 'Internal server error' } }, 500 as 500);
}
