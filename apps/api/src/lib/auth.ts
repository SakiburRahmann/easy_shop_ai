/**
 * Authentication middleware.
 *
 * Verifies Supabase access tokens (ES256, asymmetric keys published at
 * `{SUPABASE_URL}/auth/v1/.well-known/jwks.json`). No shared secret is needed
 * in the worker — JWKS is fetched and cached per-isolate.
 *
 * `attachUser`      → verifies if a bearer token is present, never rejects.
 * `requireAuth`     → rejects 401 unless a valid token was verified.
 */
import { createMiddleware } from 'hono/factory';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Env, AuthUser, Variables } from '../types';
import { unauthorized } from './http';

type AppEnv = { Bindings: Env; Variables: Variables };

const jwkCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

/** Project root URL (SUPABASE_URL may be given with a trailing /rest/v1 — strip it). */
function projectRoot(env: Env): string {
  const raw = env.SUPABASE_URL.replace(/\/+$/, '');
  return raw.endsWith('/rest/v1') ? raw.slice(0, -'/rest/v1'.length) : raw;
}

function jwks(env: Env) {
  const url = `${projectRoot(env)}/auth/v1/.well-known/jwks.json`;
  let set = jwkCache.get(url);
  if (!set) {
    set = createRemoteJWKSet(new URL(url));
    jwkCache.set(url, set);
  }
  return set;
}

async function verifyToken(env: Env, token: string): Promise<AuthUser | undefined> {
  try {
    const { payload } = await jwtVerify(token, jwks(env), { algorithms: ['ES256'] });
    const id = typeof payload.sub === 'string' ? payload.sub : undefined;
    if (!id) return undefined;
    return {
      id,
      email: typeof payload.email === 'string' ? payload.email : null,
      role: typeof payload.role === 'string' ? payload.role : 'authenticated',
    };
  } catch {
    return undefined;
  }
}

function extractBearer(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const [scheme, token] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : undefined;
}

/** Attach `c.var.user` when a valid bearer token is provided; anonymous otherwise. */
export const attachUser = createMiddleware<AppEnv>(async (c, next) => {
  const token = extractBearer(c.req.header('Authorization'));
  c.set('user', token ? await verifyToken(c.env, token) : undefined);
  await next();
});

/** Reject the request unless the caller is authenticated. */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.var.user) throw unauthorized();
  await next();
});
