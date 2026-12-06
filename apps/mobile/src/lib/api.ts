import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ApiResponse, PaginatedMeta } from '@easyshop/shared';
import { getSupabaseClient } from './supabase';

export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || 'https://easyshop-api.easyshop-api.workers.dev'
).replace(/\/$/, '');

export const WEB_APP_URL = (
  process.env.EXPO_PUBLIC_APP_URL || 'https://easyshopai.pages.dev'
).replace(/\/$/, '');

const GUEST_TOKEN_KEY = 'easyshop_mobile_guest_token';

function generateRandomId(): string {
  const bytes = new Array<string>(16);
  for (let i = 0; i < 16; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256)
      .toString(16)
      .padStart(2, '0');
  }
  return `${bytes.slice(0, 4).join('')}-${bytes.slice(4, 6).join('')}-${bytes
    .slice(6, 8)
    .join('')}-${bytes.slice(8, 10).join('')}-${bytes.slice(10).join('')}`;
}

export async function getOrCreateGuestToken(): Promise<string> {
  const existing = await AsyncStorage.getItem(GUEST_TOKEN_KEY);
  if (existing && existing.length >= 8) return existing;
  const fresh = `guest_${generateRandomId()}`;
  await AsyncStorage.setItem(GUEST_TOKEN_KEY, fresh);
  return fresh;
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
  const supabase = getSupabaseClient();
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
  const guestToken = await getOrCreateGuestToken();
  if (guestToken) {
    headers.set('X-Guest-Token', guestToken);
  }

  const url = path.startsWith('http')
    ? path
    : `${API_BASE_URL}/api/v1${path.startsWith('/') ? path : `/${path}`}`;

  const res = await fetch(url, { ...init, headers });
  let json: ApiResponse<T, M> | null = null;
  try {
    json = (await res.json()) as ApiResponse<T, M>;
  } catch {
    throw new ApiClientError('INVALID_RESPONSE', `HTTP ${res.status} invalid JSON`, res.status);
  }

  if (!res.ok || !json.ok) {
    // Some failure paths (proxies, older deploys) return ok:false without an
    // error body — never let err.code itself throw a TypeError.
    const err = !json.ok && json.error
      ? json.error
      : { code: 'HTTP_ERROR', message: `Request failed (${res.status})` };
    throw new ApiClientError(
      err.code,
      err.message,
      res.status,
      !json.ok && json.error ? json.error.details : undefined
    );
  }

  return { data: json.data, meta: json.meta };
}

export const apiGet = <T, M = PaginatedMeta>(path: string) =>
  apiRequest<T, M>(path, { method: 'GET' });

export const apiPost = <T, M = PaginatedMeta>(path: string, body?: unknown) =>
  apiRequest<T, M>(path, {
    method: 'POST',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

export const apiPatch = <T, M = PaginatedMeta>(path: string, body?: unknown) =>
  apiRequest<T, M>(path, {
    method: 'PATCH',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

export const apiPut = <T, M = PaginatedMeta>(path: string, body?: unknown) =>
  apiRequest<T, M>(path, {
    method: 'PUT',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

export const apiDelete = <T, M = PaginatedMeta>(path: string) =>
  apiRequest<T, M>(path, { method: 'DELETE' });

export function createIdempotencyKey(): string {
  return `idem_${Date.now().toString(36)}_${generateRandomId()}`;
}
