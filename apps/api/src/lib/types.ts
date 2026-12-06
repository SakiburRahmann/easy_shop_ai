import type { UserRole } from '@easyshop/shared';

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  CORS_ORIGIN?: string;
  // Workers AI REST fallback for embeddings (semantic search) when the `AI`
  // binding is not bound on this deployment. Account ID is public; the token
  // must live in a Worker secret, never in [vars].
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  AI?: {
    run: (model: string, input: { text: string[] }) => Promise<{ data?: number[][] }>;
  };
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
