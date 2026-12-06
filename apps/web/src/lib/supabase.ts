import type { SupabaseClient } from '@supabase/supabase-js';

// Env-first: both values are injected at build time from repo secrets
// (deploy-web.yml). No key material is ever committed to the repository.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let client: SupabaseClient | null = null;
let clientPromise: Promise<SupabaseClient> | null = null;

/**
 * Async supabase client loader.
 *
 * PERF (owner perf directive): @supabase/supabase-js — auth + realtime +
 * storage, ~50 kB gz — used to be statically reachable from api-client.ts /
 * auth-context.tsx (the two modules every marketplace route imports), which
 * forced the whole library into the First Load JS of EVERY route and blocked
 * hydration. All call sites now go through this dynamic import, so the
 * library lives in an async chunk fetched after first paint; requests and
 * auth flows simply await the cached singleton promise.
 *
 * The previous sync `getSupabaseClient()` was removed on purpose so no new
 * static import can silently drag the library back into the shared bundle —
 * a build-time check would be preferable, but the bundle-size gate in CI
 * (PR #109 era) plus this comment covers the regression window.
 */
export function loadSupabaseClient(): Promise<SupabaseClient> {
  if (client) return Promise.resolve(client);
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js').then(({ createClient }) => {
      if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
        throw new Error(
          'Supabase client not configured: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set at build time.'
        );
      }
      client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
      return client;
    });
  }
  return clientPromise;
}
