/**
 * Shared application types for the commerce API worker.
 * Secrets (SUPABASE_SECRET_KEY, SUPABASE_ANON_KEY, GEMINI_API_KEY) are injected
 * by the platform — never committed, never returned to clients.
 */
export type Env = {
  ENVIRONMENT: string;
  ALLOWED_ORIGINS: string;
  SUPABASE_URL: string;
  SUPABASE_SECRET_KEY: string;
  SUPABASE_ANON_KEY: string;
  GEMINI_API_KEY?: string;
};

/** The authenticated caller, extracted from a verified Supabase JWT. */
export type AuthUser = {
  id: string;
  email: string | null;
  role: string;
};

/** Per-request context variables attached by middleware. */
export type Variables = {
  user: AuthUser | undefined;
};
