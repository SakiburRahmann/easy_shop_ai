import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { PaginatedMeta } from '@easyshop/shared';
import { ApiError } from './errors.js';
import type { Env } from './types.js';

export function getPublicSupabaseKey(env: Env): string {
  return env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
}

/**
 * supabase-js appends `/rest/v1`, `/auth/v1`, ... itself. Some environments
 * (e.g. the vault) hand out SUPABASE_URL already containing `/rest/v1`, which
 * would double-prefix every request. Normalize to the project root once.
 */
export function getProjectSupabaseUrl(env: Env): string {
  const raw = (env.SUPABASE_URL || '').replace(/\/+$/, '');
  return raw.endsWith('/rest/v1') ? raw.slice(0, -'/rest/v1'.length) : raw;
}

export function createAdminClient(env: Env): SupabaseClient {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    throw new ApiError(500, 'CONFIG_ERROR', 'Server Supabase credentials are not configured');
  }
  return createClient(getProjectSupabaseUrl(env), env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function createAnonClient(env: Env): SupabaseClient {
  if (!env.SUPABASE_URL) {
    throw new ApiError(500, 'CONFIG_ERROR', 'SUPABASE_URL is not configured');
  }
  return createClient(getProjectSupabaseUrl(env), getPublicSupabaseKey(env), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function createUserClient(env: Env, jwt: string): SupabaseClient {
  if (!env.SUPABASE_URL) {
    throw new ApiError(500, 'CONFIG_ERROR', 'SUPABASE_URL is not configured');
  }
  return createClient(getProjectSupabaseUrl(env), getPublicSupabaseKey(env), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        Authorization: `Bearer ${jwt}`,
      },
    },
  });
}

export function getPaginationRange(page: number, limit: number): { from: number; to: number } {
  const safePage = Math.max(1, page);
  const safeLimit = Math.min(50, Math.max(1, limit));
  const from = (safePage - 1) * safeLimit;
  const to = from + safeLimit - 1;
  return { from, to };
}

export function buildPaginatedMeta(page: number, limit: number, total: number): PaginatedMeta {
  const safeLimit = Math.min(50, Math.max(1, limit));
  return {
    page: Math.max(1, page),
    limit: safeLimit,
    total,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
  };
}
