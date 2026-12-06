import type { Context, Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { z, ZodError, type ZodTypeAny } from 'zod';
import type { AppEnv } from './types.js';

export class ApiError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: ContentfulStatusCode, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function jsonOk<T, M = Record<string, unknown>>(
  c: Context<AppEnv>,
  data: T,
  status: ContentfulStatusCode = 200,
  meta?: M
) {
  return c.json(
    meta !== undefined ? { ok: true as const, data, meta } : { ok: true as const, data },
    status
  );
}

export function jsonError(
  c: Context<AppEnv>,
  status: ContentfulStatusCode,
  code: string,
  message: string,
  details?: unknown
) {
  return c.json(
    {
      ok: false as const,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    status
  );
}

export async function parseJsonBody<S extends ZodTypeAny>(c: Context<AppEnv>, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'Request body must be valid JSON');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid request payload', parsed.error.flatten());
  }
  return parsed.data;
}

export function parseQuery<S extends ZodTypeAny>(c: Context<AppEnv>, schema: S): z.infer<S> {
  const url = new URL(c.req.url);
  const raw: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    raw[key] = value;
  });
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid query parameters', parsed.error.flatten());
  }
  return parsed.data;
}

export function registerErrorHandlers(app: Hono<AppEnv>) {
  app.onError((err, c) => {
    if (err instanceof ApiError) {
      // 5xx ApiErrors are internal failures, NOT intentional client-facing
      // UX: 80+ call sites construct them with raw upstream messages
      // (supabase-js / PostgREST error bodies — a full upstream Cloudflare
      // HTML block page was observed live inside a DB_ERROR message on
      // 2026-12-06). Clients get the generic professional message plus the
      // requestId correlation handle; the original goes to server logs.
      // 4xx messages stay untouched — those are deliberate UX copy.
      if (err.status >= 500) {
        const requestId = c.get('requestId');
        console.error('[API_INTERNAL]', requestId, err.code, err.message);
        return jsonError(
          c,
          err.status,
          err.code,
          'Something went wrong on our side. Please try again shortly.',
          requestId ? { requestId } : undefined
        );
      }
      return jsonError(c, err.status, err.code, err.message, err.details);
    }
    if (err instanceof ZodError) {
      return jsonError(c, 400, 'VALIDATION_ERROR', 'Validation failed', err.flatten());
    }
    // Unexpected error: log everything server-side, but NEVER surface the raw
    // message to the client — internal messages can disclose database/schema
    // details (Postgres constraint names, table/column names, driver errors)
    // and read as unprofessional to shoppers. The client gets a generic,
    // professional reply plus the request id so support/engineering can
    // correlate the log line with the exact request.
    const requestId = c.get('requestId');
    console.error('[API_ERROR]', requestId, err);
    return jsonError(
      c,
      500,
      'INTERNAL_ERROR',
      'Something went wrong on our side. Please try again shortly.',
      requestId ? { requestId } : undefined
    );
  });

  app.notFound((c) => jsonError(c, 404, 'NOT_FOUND', `Route not found: ${c.req.method} ${c.req.path}`));
}
