/**
 * Typed PostgREST client for Supabase over plain fetch.
 *
 * Why not @supabase/supabase-js here? The commerce API needs precise control of
 * headers, count queries and RPC calls; a thin fetch wrapper keeps the Worker
 * bundle small (free-tier CPU budget) and avoids pull-in of realtime/storage
 * code paths we do not use server-side.
 *
 * Two credential levels:
 *  - service (SUPABASE_SECRET_KEY): bypasses RLS — only for server-authoritative
 *    writes and admin reads. Every use must be ownership-checked in code or RPC.
 *  - anon (SUPABASE_ANON_KEY / publishable): for reads the public is allowed
 *    (catalog, storefronts) so Postgres RLS on public tables stays the guardrail.
 */
import type { Env } from '../types';
import { HttpError, badRequest, notFound, conflict, unprocessable } from './http';

type Credential = 'service' | 'anon';

export interface PgRestOptions {
  /** Query params, arrays become `in.(a,b)`-friendly repeated keys. */
  params?: Record<string, string | number | boolean | undefined | null>;
  /** Ask PostgREST for the total row count (Content-Range). */
  count?: boolean;
  /** Prefer header additions, e.g. `return=representation`. */
  prefer?: string[];
}

export interface CountedResult<T> {
  data: T;
  total: number | null;
}

export class PgRest {
  constructor(
    private readonly env: Env,
    private readonly cred: Credential,
  ) {}

  private get key(): string {
    return this.cred === 'service' ? this.env.SUPABASE_SECRET_KEY : this.env.SUPABASE_ANON_KEY;
  }

  private get base(): string {
    // SUPABASE_URL may be provided as the bare project URL or already include
    // `/rest/v1` (vault format). Normalize so paths never double-prefix.
    const raw = this.env.SUPABASE_URL.replace(/\/+$/, '');
    return raw.endsWith('/rest/v1') ? raw : `${raw}/rest/v1`;
  }

  private headers(prefer?: string[]): Record<string, string> {
    const h: Record<string, string> = {
      apikey: this.key,
      Authorization: `Bearer ${this.key}`,
      'Content-Type': 'application/json',
    };
    if (prefer?.length) h.Prefer = prefer.join(',');
    return h;
  }

  private url(path: string, opts: PgRestOptions = {}): string {
    const base = `${this.base}/${path}`;
    const params = opts.params ?? {};
    const search = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) search.set(k, String(v));
    }
    const qs = search.toString();
    return qs ? `${base}?${qs}` : base;
  }

  /** Map PostgREST error payloads onto stable HttpErrors. */
  private mapError(status: number, body: unknown): HttpError {
    const e = body as { message?: string; code?: string; details?: string; hint?: string } | null;
    const message = e?.message || `PostgREST error ${status}`;
    const code = e?.code ?? '';
    if (status === 404 || code === 'PGRST116') return notFound(message);
    if (code === '23505') return conflict(message, { details: e?.details });
    if (code.startsWith('23') || code.startsWith('22')) return unprocessable(message, { details: e?.details });
    if (status === 400) return badRequest(message, { details: e?.details });
    return new HttpError(502, 'internal', message, { details: e?.details });
  }

  async raw<T = unknown>(method: string, path: string, opts: PgRestOptions = {}, body?: unknown): Promise<CountedResult<T>> {
    const headers = this.headers(opts.prefer ?? (opts.count ? ['count=exact'] : undefined));
    const res = await fetch(this.url(path, opts), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      let payload: unknown = null;
      try {
        payload = await res.json();
      } catch {
        payload = null;
      }
      throw this.mapError(res.status, payload);
    }
    let total: number | null = null;
    if (opts.count) {
      const range = res.headers.get('content-range'); // e.g. "0-23/57" or "*/57"
      if (range) {
        const m = /\/(\d+|\*)$/.exec(range);
        total = m && m[1] !== '*' ? Number(m[1]) : null;
      }
    }
    const text = await res.text();
    const data = (text ? JSON.parse(text) : null) as T;
    return { data, total };
  }

  select<T = unknown>(path: string, opts: PgRestOptions = {}): Promise<CountedResult<T>> {
    return this.raw<T>('GET', path, opts);
  }

  rpc<T = unknown>(fn: string, args: Record<string, unknown>, opts: PgRestOptions = {}): Promise<CountedResult<T>> {
    return this.raw<T>('POST', `rpc/${fn}`, opts, args);
  }

  insert<T = unknown>(table: string, body: unknown, opts: PgRestOptions = {}): Promise<CountedResult<T>> {
    return this.raw<T>('POST', table, { ...opts, prefer: ['return=representation', ...(opts.prefer ?? [])] }, body);
  }

  update<T = unknown>(table: string, body: unknown, opts: PgRestOptions = {}): Promise<CountedResult<T>> {
    return this.raw<T>('PATCH', table, { ...opts, prefer: ['return=representation', ...(opts.prefer ?? [])] }, body);
  }

  remove<T = unknown>(table: string, opts: PgRestOptions = {}): Promise<CountedResult<T>> {
    return this.raw<T>('DELETE', table, { ...opts, prefer: ['return=representation', ...(opts.prefer ?? [])] });
  }
}

export const serviceClient = (env: Env) => new PgRest(env, 'service');
export const anonClient = (env: Env) => new PgRest(env, 'anon');
