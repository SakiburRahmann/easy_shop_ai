/**
 * G1-SHARED ARCH-05 — canonical search results contract.
 *
 * ONE home for the semantic-fallback gate that was duplicated byte-identical
 * in web marketplace-helpers.ts and mobile search-helpers.ts: the /search
 * grid must SAY OUT LOUD when the API served "closest matches" after a
 * lexical miss (meta.semantic: true), instead of silently implying the query
 * matched. The honest-notice COPY stays surface-specific by design (web's
 * names the assistant "Shop Guide", mobile says "Platform AI assistant") —
 * only the GATE is shared.
 */

/** Structural view of the list meta flag (see ProductsListResponse in types.ts). */
export interface SemanticFallbackMeta {
  semantic?: boolean;
}

/**
 * True when the results grid must show the semantic-fallback notice.
 *
 * The API serves the closest catalog items with `meta.semantic: true` only
 * after a lexical miss (a lexical hit never sets the flag). A non-empty
 * trimmed query is required so pure facet browsing (empty query box) never
 * trips the notice.
 */
export function isSemanticFallbackResults(
  query: string | undefined | null,
  meta: SemanticFallbackMeta | null | undefined,
): boolean {
  return Boolean(query && query.trim().length > 0 && meta?.semantic === true);
}
