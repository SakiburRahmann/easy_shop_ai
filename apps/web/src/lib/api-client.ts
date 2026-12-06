import type { ApiResponse, PaginatedMeta } from '@easyshop/shared';
import { loadSupabaseClient } from './supabase';
import { API_ORIGIN } from './site-config';

/** Backend API origin — resolved centrally in lib/site-config from
 * NEXT_PUBLIC_API_URL (production fallback documented there). */
export const API_BASE_URL = API_ORIGIN;

const GUEST_TOKEN_KEY = 'easyshop_guest_token';

export function getOrCreateGuestToken(): string {
  if (typeof window === 'undefined') return '';
  let token = window.localStorage.getItem(GUEST_TOKEN_KEY);
  if (!token) {
    token = `guest_${crypto.randomUUID()}`;
    window.localStorage.setItem(GUEST_TOKEN_KEY, token);
  }
  return token;
}

/**
 * Start a fresh guest identity once a guest cart was merged into an account,
 * so the same lines can never be merged into a second account later.
 */
export function rotateGuestToken(): string {
  if (typeof window === 'undefined') return '';
  const token = `guest_${crypto.randomUUID()}`;
  try {
    window.localStorage.setItem(GUEST_TOKEN_KEY, token);
  } catch {
    // Storage blocked: the token is still returned for this page session.
  }
  return token;
}

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: unknown;

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export async function apiRequest<T, M = PaginatedMeta>(
  path: string,
  init: RequestInit = {}
): Promise<{ data: T; meta?: M }> {
  const supabase = await loadSupabaseClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (session?.access_token) {
    headers.set('Authorization', `Bearer ${session.access_token}`);
  }
  const guestToken = getOrCreateGuestToken();
  if (guestToken) {
    headers.set('X-Guest-Token', guestToken);
  }

  const url = path.startsWith('http') ? path : `${API_BASE_URL}/api/v1${path.startsWith('/') ? path : `/${path}`}`;
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers });
  } catch (err) {
    if (init.signal?.aborted) throw err;
    throw new ApiClientError('NETWORK_ERROR', 'Network error. Check your connection and try again.', 0);
  }

  let json: ApiResponse<T, M> | null = null;
  try {
    json = (await res.json()) as ApiResponse<T, M>;
  } catch {
    throw new ApiClientError('INVALID_RESPONSE', `HTTP ${res.status} invalid JSON`, res.status);
  }

  if (!res.ok || !json.ok) {
    const err = !json.ok ? json.error : { code: 'HTTP_ERROR', message: `Request failed (${res.status})` };
    throw new ApiClientError(err.code, err.message, res.status, !json.ok ? json.error.details : undefined);
  }

  return { data: json.data, meta: json.meta };
}

export type { PaginatedMeta } from '@easyshop/shared';

/** Query params helper: undefined/'' values are skipped, arrays repeat keys. */
export type QueryParams = Record<string, string | number | boolean | string[] | undefined>;

export function withQuery(path: string, query?: QueryParams): string {
  if (!query) return path;
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === '') continue;
    if (Array.isArray(value)) {
      for (const v of value) sp.set(key, v);
    } else {
      sp.set(key, String(value));
    }
  }
  const qs = sp.toString();
  if (!qs) return path;
  return path.includes('?') ? `${path}&${qs}` : `${path}?${qs}`;
}

export const apiGet = <T, M = PaginatedMeta>(path: string, query?: QueryParams) =>
  apiRequest<T, M>(withQuery(path, query), { method: 'GET' });
export const apiPost = <T, M = PaginatedMeta>(path: string, body?: unknown) =>
  apiRequest<T, M>(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined });
export const apiPatch = <T, M = PaginatedMeta>(path: string, body?: unknown) =>
  apiRequest<T, M>(path, { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined });
export const apiPut = <T, M = PaginatedMeta>(path: string, body?: unknown) =>
  apiRequest<T, M>(path, { method: 'PUT', body: body !== undefined ? JSON.stringify(body) : undefined });
export const apiDelete = <T, M = PaginatedMeta>(path: string) => apiRequest<T, M>(path, { method: 'DELETE' });
