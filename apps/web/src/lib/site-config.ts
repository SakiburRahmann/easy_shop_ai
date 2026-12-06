/**
 * Central site configuration — the single source of truth for every absolute
 * origin the web app emits (metadata, JSON-LD, preconnects, OG/share URLs,
 * next.config image hosts).
 *
 * Why this exists: deploy-web.yml already injects NEXT_PUBLIC_APP_URL /
 * NEXT_PUBLIC_API_URL / NEXT_PUBLIC_SUPABASE_URL at build time, but individual
 * modules used to hardcode the origins as string literals. A custom domain or
 * staging environment then required code edits scattered across the codebase
 * (exactly the kind of hardcoding that should be dynamic). Every origin now
 * resolves here once, from env, with the current production values as the
 * documented fallback so behavior is unchanged when env is absent (local dev,
 * unit tests, CI build without secrets).
 */

export interface SiteEnvLike {
  NEXT_PUBLIC_APP_URL?: string;
  NEXT_PUBLIC_API_URL?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
}

/** Production fallbacks — identical to the values the code previously
 * hardcoded, so deployments without env keep working byte-for-byte. */
export const DEFAULT_SITE_ORIGIN = 'https://easyshopai.pages.dev';
export const DEFAULT_API_ORIGIN = 'https://easyshop-api.easyshop-api.workers.dev';
export const DEFAULT_SUPABASE_ORIGIN = 'https://svalsqonflrvtmvrnafa.supabase.co';

/**
 * Normalize a user/env-provided origin into a clean URL origin:
 * - trims whitespace, drops trailing slashes
 * - assumes https:// when no scheme was given
 * - strips any path/query/hash (origins only)
 * Returns null when nothing usable remains (undefined/empty/invalid).
 */
export function normalizeOrigin(raw: string | undefined | null): string | null {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  const withScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    // Only http(s) origins are meaningful for links, preconnects and metadata.
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

export interface SiteConfig {
  /** Public site origin, e.g. "https://easyshopai.pages.dev" (metadataBase, JSON-LD, share URLs). */
  siteOrigin: string;
  /** Backend API origin (Workers), e.g. preconnect + canonical API references. */
  apiOrigin: string;
  /** Supabase project origin, e.g. preconnect + allowed image host. */
  supabaseOrigin: string;
}

/**
 * Resolve the site config from an env-like bag (pure — dependency-injectable
 * so unit tests can exercise every branch without mutating process.env).
 */
export function resolveSiteConfig(env: SiteEnvLike = {}): SiteConfig {
  return {
    siteOrigin: normalizeOrigin(env.NEXT_PUBLIC_APP_URL) ?? DEFAULT_SITE_ORIGIN,
    apiOrigin: normalizeOrigin(env.NEXT_PUBLIC_API_URL) ?? DEFAULT_API_ORIGIN,
    supabaseOrigin: normalizeOrigin(env.NEXT_PUBLIC_SUPABASE_URL) ?? DEFAULT_SUPABASE_ORIGIN,
  };
}

/** Build-time snapshot of the NEXT_PUBLIC_* vars (inlined by Next/Webpack). */
const BUILD_ENV: SiteEnvLike = {
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
};

export const SITE_CONFIG = resolveSiteConfig(BUILD_ENV);
export const SITE_ORIGIN = SITE_CONFIG.siteOrigin;
export const API_ORIGIN = SITE_CONFIG.apiOrigin;
export const SUPABASE_ORIGIN = SITE_CONFIG.supabaseOrigin;

/**
 * Join an absolute origin with a root-relative path safely:
 * siteUrl('/store/x') -> "https://<origin>/store/x" (no double slashes,
 * query strings preserved).
 */
export function absoluteUrl(origin: string, path: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return `${cleanOrigin}${suffix}`;
}

/** Public URL of a storefront page, e.g. for OG metadata and share links. */
export function storeUrl(slug: string): string {
  return absoluteUrl(SITE_ORIGIN, `/store/${slug}`);
}

/** Hostname of the Supabase project, for next/image remotePatterns. */
export function supabaseImageHost(): string {
  try {
    return new URL(SUPABASE_ORIGIN).hostname;
  } catch {
    return DEFAULT_SUPABASE_ORIGIN.replace(/^https?:\/\//, '');
  }
}
