/**
 * Semantic search plumbing: query embeddings + result merging.
 *
 * Migration 0002 introduced pgvector columns and `match_*_semantic` RPCs, but
 * nothing produced embeddings, so the feature never ran. This module closes
 * the loop:
 *  - `embedQuery` turns a search string into the 1024-dim vector bge-m3 was
 *    chosen for. It prefers the `env.AI` binding (in-Worker, no egress cost)
 *    and falls back to the Workers AI REST API; when neither is configured it
 *    returns null and callers silently keep the full-text-only behavior, so a
 *    missing credential can never break search.
 *  - `mergeSearchResults` / `inMemoryPaginate` keep the semantic pass
 *    conflict-free with the full-text pagination contract.
 *
 * Deliberately does NOT touch `wrangler.toml` or `lib/ai/provider.ts` (the
 * Gemini provider abstraction) — embeddings and chat generation are separate
 * concerns with separate failure modes.
 */

export const EMBEDDING_MODEL = '@cf/baai/bge-m3';
export const EMBEDDING_DIMENSIONS = 1024;

/** Subset of `AppEnv` the embedding path needs (kept narrow for tests). */
export interface SemanticEnv {
  // Matches the widened `Env['AI']` signature (provider fallback shares the
  // binding); payloads are validated by parseEmbeddingResponse.
  AI?: { run: (model: string, input: Record<string, unknown>) => Promise<unknown> };
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
}

interface EmbeddingCandidateRow {
  title?: string | null;
  subtitle?: string | null;
  brand?: string | null;
  description?: string | null;
  name?: string | null;
  tagline?: string | null;
  category_id?: string | null;
  subcategory_id?: string | null;
  price_cents?: number | null;
}

/**
 * The exact text a product is embedded from. The backfill script uses the same
 * shape, so query and document embeddings always come from comparable inputs —
 * a mismatch there would silently degrade similarity quality.
 */
export function buildProductEmbeddingText(row: EmbeddingCandidateRow): string {
  const parts = [
    row.title,
    row.subtitle,
    row.brand,
    row.description,
    row.category_id ? `category: ${row.category_id}` : null,
    row.subcategory_id ? `subcategory: ${row.subcategory_id}` : null,
    typeof row.price_cents === 'number' ? `price: $${(row.price_cents / 100).toFixed(2)}` : null,
  ].filter((part): part is string => typeof part === 'string' && part.trim().length > 0);
  return parts.join(' — ').slice(0, 2000);
}

export function buildStoreEmbeddingText(row: EmbeddingCandidateRow): string {
  const parts = [
    row.name,
    row.tagline,
    row.description,
    row.category_id ? `category: ${row.category_id}` : null,
    row.subcategory_id ? `subcategory: ${row.subcategory_id}` : null,
  ].filter((part): part is string => typeof part === 'string' && part.trim().length > 0);
  return parts.join(' — ').slice(0, 2000);
}

/**
 * Validate an embedding payload from either provider. Returns null instead of
 * throwing — a malformed response must degrade to full-text search, never a
 * 500 on the public search path.
 */
export function parseEmbeddingResponse(payload: unknown): number[] | null {
  const data = (payload as { data?: unknown } | null)?.data;
  const vector = Array.isArray(data) ? data[0] : undefined;
  if (!Array.isArray(vector) || vector.length !== EMBEDDING_DIMENSIONS) return null;
  return vector.every((n) => typeof n === 'number' && Number.isFinite(n)) ? vector : null;
}

/**
 * Embed a search query. Binding first (fastest, no egress), REST second, null
 * when unavailable. All failures — including a dimension mismatch — degrade to
 * null so the route keeps answering with full-text results.
 */
export async function embedQuery(text: string, env: SemanticEnv): Promise<number[] | null> {
  const input = text.trim().slice(0, 2000);
  if (!input) return null;

  if (env.AI) {
    try {
      const result = await env.AI.run(EMBEDDING_MODEL, { text: [input] });
      const vector = parseEmbeddingResponse(result);
      if (vector) return vector;
    } catch {
      // Fall through to the REST path.
    }
  }

  const accountId = env.CLOUDFLARE_ACCOUNT_ID;
  const token = env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !token) return null;
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${EMBEDDING_MODEL}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: [input] }),
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as { result?: unknown };
    return parseEmbeddingResponse(payload.result);
  } catch {
    return null;
  }
}

/** Vector text pgvector accepts: `"[0.1,0.2]"`. Sent as an RPC string arg. */
export function vectorToText(vector: number[]): string {
  return JSON.stringify(vector);
}

/**
 * Merge full-text and semantic results: exact hits keep their order, semantic
 * neighbors fill the tail without duplicating anything.
 */
export function mergeSearchResults<T extends { id: string }>(primary: T[], secondary: T[], limit: number): T[] {
  const seen = new Set(primary.map((row) => row.id));
  const merged = [...primary];
  for (const row of secondary) {
    if (merged.length >= limit) break;
    if (!seen.has(row.id)) {
      seen.add(row.id);
      merged.push(row);
    }
  }
  return merged;
}

/** Server-side pagination for the in-memory semantic result list. */
export function inMemoryPaginate<T>(rows: T[], page: number, limit: number): { rows: T[]; total: number } {
  const safeLimit = Math.min(50, Math.max(1, limit));
  const safePage = Math.max(1, page);
  const start = (safePage - 1) * safeLimit;
  return { rows: rows.slice(start, start + safeLimit), total: rows.length };
}
