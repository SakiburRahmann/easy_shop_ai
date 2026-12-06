/**
 * Query-filter sanitizers for public catalog routes.
 *
 * Hostile-but-benign inputs must fail validation (4xx) — never reach the
 * database and never produce a 500. Live evidence (2026-12-06): an unescaped
 * brand filter let `GET /products?brand=' OR 1=1 --` through to PostgREST /
 * the upstream WAF, which answered with an HTML error page that then leaked
 * through the DB_ERROR envelope.
 *
 * Professional-practices note (owner directive): the brand whitelist is
 * deliberately permissive about unicode — real seller brands are arbitrary
 * human text — and only rejects characters that never occur in a brand name
 * but do occur in SQL/meta syntax.
 */

/** Characters/sequences that never appear in a legitimate brand name.
 * Apostrophes stay legal (O'Brien, Levi's) — supabase-js quotes filter values
 * so they cannot break PostgREST syntax, and the sanitized 5xx envelope is
 * the second line of defense for anything upstream WAFs object to. */
const HOSTILE_BRAND_PATTERN = /[";\\]|--|\/\*|\*\//;

/** Escape LIKE/ILIKE metacharacters so "50% Off" matches literally, not as
 * "5" + any-chars + " Off". PostgREST's default escape character is backslash. */
export function escapeIlikeWildcard(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export type BrandFilterResult =
  | { ok: true; value: string }
  | { ok: false; reason: string };

/** Validate + normalize a client-supplied brand filter. Empty/whitespace-only
 * input yields {ok:true, value:''} meaning "no filter". */
export function sanitizeBrandFilter(raw: string | null | undefined): BrandFilterResult {
  if (raw === null || raw === undefined) return { ok: true, value: '' };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: '' };
  if (trimmed.length > 100) return { ok: false, reason: 'Brand filter too long' };
  if (HOSTILE_BRAND_PATTERN.test(trimmed)) {
    return { ok: false, reason: 'Brand filter contains unsupported characters' };
  }
  return { ok: true, value: escapeIlikeWildcard(trimmed) };
}
