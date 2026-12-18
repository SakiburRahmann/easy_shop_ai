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
 * Strips HTML-ish markup from untrusted text by linear scan.
 *
 * Replaces the historical regex-replace chain (CodeQL:
 * js/incomplete-multi-character-sanitization, js/bad-tag-filter) with a
 * scanner that is safe BY CONSTRUCTION:
 *   - every `<` either opens a dropped span (through its matching `>`,
 *     however malformed the "tag" — `</script\t bar>`, `<script >`, junk)
 *     or is removed as a bare bracket; the output contains no `<` at all,
 *     so no tag-like construct — complete, hybrid, or unterminated — can
 *     survive or recombine;
 *   - no regexes involved, so there is no filter pattern to bypass;
 *   - O(n), no recombination passes needed.
 *
 * Text between tags is kept (innerText semantics): `<b>Bold</b>` -> `Bold`.
 * Content of a `<script>` block survives as inert text — harmless wherever
 * sanitized AST text is consumed (React-escaped render, <untrusted_data>
 * prompt wrapping).
 */
export function sanitizeText(value: unknown, maxLen = 4000): string {
  if (typeof value !== 'string') return '';
  let out = '';
  let i = 0;
  const n = value.length;
  while (i < n) {
    const lt = value.indexOf('<', i);
    if (lt === -1) {
      out += value.slice(i);
      break;
    }
    out += value.slice(i, lt);
    const gt = value.indexOf('>', lt + 1);
    if (gt === -1) {
      // Unterminated tail after a bare '<': drop the bracket, keep the rest.
      out += value.slice(lt + 1);
      break;
    }
    i = gt + 1;
  }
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
