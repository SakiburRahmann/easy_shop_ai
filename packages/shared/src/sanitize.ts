/**
 * Canonical AST sanitizer (ARCH-02 completion, G1-SHARED).
 *
 * Single source of truth for AI-produced / untrusted PageBuilderAST content.
 * Built ON TOP of the hardened URL validators in `ast.ts` (`isSafeHttpOrRelativeUrl`,
 * `isSafeImageUrl`) — nothing here re-implements URL policy. Consumers:
 *   - apps/api Seller AI visual-editor mutations (`applyAstMutations` gate)
 *   - apps/api seller-ai route (`validateAndSanitizeAst` on every AST write)
 *
 * The deep walker sanitizes every string field by key shape:
 *   - imageUrl-ish keys  -> sanitizeImageUrl  (raster data URLs allowed, SVG rejected)
 *   - url/href-ish keys  -> sanitizeUrl       (http(s) + relative only)
 *   - everything else    -> sanitizeText      (script/tag strip + length clamp)
 *
 * Regression-proof against the audit's bypass class: protocol-relative
 * (`//evil.com`) and backslash-relative (`/\evil.com`) URLs are rejected by the
 * shared validators, control characters are rejected, and `data:image/svg+xml`
 * never passes the raster-only data-URL guard.
 */

import { isSafeHttpOrRelativeUrl, isSafeImageUrl, PageBuilderASTSchema, type PageBuilderAST } from './ast.js';

/**
 * Strips script blocks and any remaining HTML-ish tags from untrusted text.
 *
 * Hardens the historical one-pass version against the two weaknesses CodeQL
 * flags (js/incomplete-multi-character-sanitization, js/bad-tag-filter):
 *   1. single-pass removal can RECOMBINE hybrid fragments
 *      (`<scr<script></script>ipt>` -> `<script>`) — removal iterates until
 *      the text is stable, so fragments cannot reassemble into live markup;
 *   2. the strict `</script>` end tag missed whitespace variants
 *      (`</script >`) — end tags are whitespace-tolerant;
 *   3. an unterminated trailing tag-like chunk (no closing `>`) could
 *      survive the loop — any residual `<` is removed afterwards, so the
 *      output structurally cannot contain an opening tag.
 */
export function sanitizeText(value: unknown, maxLen = 4000): string {
  if (typeof value !== 'string') return '';
  let out = value;
  let prev: string | null = null;
  while (out !== prev) {
    prev = out;
    out = out
      .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
      .replace(/<[^>]*>/g, '');
  }
  out = out.replace(/</g, '');
  return out.trim().slice(0, maxLen);
}

function hasUnsafeControlOrProtocolRelative(trimmed: string): boolean {
  // eslint-disable-next-line no-control-regex -- intentional: detect control characters in URLs (SEC-10/ARCH-02 sanitizer)
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return true;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return true;
  return false;
}

export function sanitizeUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (hasUnsafeControlOrProtocolRelative(trimmed)) return undefined;
  if (!isSafeHttpOrRelativeUrl(trimmed)) return undefined;
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return trimmed;
  try {
    return new URL(trimmed).toString();
  } catch {
    return undefined;
  }
}

export function sanitizeImageUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (hasUnsafeControlOrProtocolRelative(trimmed)) return undefined;
  if (!isSafeImageUrl(trimmed)) return undefined;
  if (trimmed.startsWith('/') || trimmed.startsWith('#') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  try {
    return new URL(trimmed).toString();
  } catch {
    return undefined;
  }
}

export function sanitizeAstDeep<T>(value: T): T {
  if (value == null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAstDeep(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (typeof val === 'string') {
      if (key === 'imageUrl' || key.toLowerCase().includes('imageurl')) {
        out[key] = sanitizeImageUrl(val) ?? '';
      } else if (key.toLowerCase().includes('url') || key.toLowerCase().endsWith('href') || key === 'ogImage') {
        out[key] = sanitizeUrl(val) ?? '';
      } else {
        out[key] = sanitizeText(val);
      }
    } else if (typeof val === 'object' && val !== null) {
      out[key] = sanitizeAstDeep(val);
    } else {
      out[key] = val;
    }
  }
  return out as T;
}

export function validateAndSanitizeAst(rawAst: unknown): PageBuilderAST {
  const sanitized = sanitizeAstDeep(rawAst);
  return PageBuilderASTSchema.parse(sanitized);
}
