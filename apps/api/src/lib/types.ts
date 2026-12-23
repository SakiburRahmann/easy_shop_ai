import type { UserRole } from '@easyshop/shared';

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_FALLBACK_MODELS?: string;
  /**
   * AI-04 (Charter 9.8): platform-wide daily AI token budget. When the
   * UTC-day ledger crosses this, AI answers degrade to each route's
   * non-AI fallback ("AI is busy"). Default 2,000,000 when unset.
   */
  AI_DAILY_TOKEN_BUDGET?: string;
  /**
   * Fraction of the budget where the breaker starts preferring the
   * cheapest capable model (economy mode). 0 < ratio < 1; default 0.8.
   */
  AI_SPEND_SOFT_RATIO?: string;
  /**
   * Deploy-time CORS origin allowlist, consumed by isAllowedCorsOrigin().
   * - CORS_ORIGIN: the web app origin (set in wrangler.toml [vars]).
   * - CORS_ALLOWED_ORIGINS: comma-separated EXTRA exact origins (e.g. a
   *   custom domain) without a code change. Defaults always remain active.
   */
  CORS_ORIGIN?: string;
  CORS_ALLOWED_ORIGINS?: string;
  // Workers AI REST fallback for embeddings (semantic search) when the `AI`
  // binding is not bound on this deployment. Account ID is public; the token
  // must live in a Worker secret, never in [vars].
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  /** Workers AI model used as the in-region fallback AI provider. */
  WORKERS_AI_MODEL?: string;
  /** Cloudflare Workers AI binding (see [ai] in wrangler.toml). */
  AI?: {
    run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
  };
  /**
   * Cloudflare Rate Limiting bindings (see [[unsafe.bindings]] in
   * wrangler.toml). Edge-wide counters: limits hold across Worker isolates.
   * Optional so wrangler dev / tests fall back to the in-memory limiter.
   */
  RATE_LIMITER_SIGNUP?: { limit(input: { key: string }): Promise<{ success: boolean }> };
  RATE_LIMITER_AI?: { limit(input: { key: string }): Promise<{ success: boolean }> };
  RATE_LIMITER_CHAT?: { limit(input: { key: string }): Promise<{ success: boolean }> };
  RATE_LIMITER_LEADS?: { limit(input: { key: string }): Promise<{ success: boolean }> };
  RATE_LIMITER_ANALYTICS?: { limit(input: { key: string }): Promise<{ success: boolean }> };
  RATE_LIMITER_DISCOUNT?: { limit(input: { key: string }): Promise<{ success: boolean }> };
  /**
   * Durable Object binding for the AUTHORITATIVE cross-isolate limiter
   * (see [durable_objects] in wrangler.toml and lib/rate-limit-do.ts).
   * Strongly consistent counters that hold across isolates AND colos —
   * required because the ratelimit binding over-allows from some colos
   * (Cloudflare developer-platform#123) and per-isolate counters never
   * accumulate under Cloudflare's isolate spreading.
   */
  RATE_LIMIT_DO?: import('@cloudflare/workers-types').DurableObjectNamespace;
}

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
  avatarUrl: string | null;
}

export interface AppVariables {
  user: AuthUser | null;
  userId: string | null;
  jwt: string | null;
  guestToken: string | null;
  requestId: string;
}

export type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};
