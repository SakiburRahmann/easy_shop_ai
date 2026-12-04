import type { UserRole } from '@easyshop/shared';

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  CORS_ORIGIN?: string;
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
