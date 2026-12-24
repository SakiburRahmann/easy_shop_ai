export interface AiProductDefaults {
  fulfillmentType: 'physical' | 'digital' | 'service';
  trackInventory: boolean;
  stockQty: number;
  priceCents: number;
}

/** Matches the shared product schemas' int4 column ceiling (schemas.ts INT4_MAX). */
const AI_PATCH_INT4_MAX = 2147483647;

/** Mirrors CreateProductObjectSchema caps (title 160 / subtitle 240 / description 8000). */
export interface AiProductUpdatePatch {
  title?: string;
  subtitle?: string;
  description?: string;
  priceCents?: number;
  stockQty?: number;
  fulfillmentType?: 'physical' | 'digital' | 'service';
}

/**
 * Normalizes a Seller AI product-update request into a minimal, validated
 * patch. Returns null when the input carries no valid field (or an explicit
 * but invalid one) so the caller can report honesty notices instead of
 * guessing. Deliberately does NOT accept `status` — archiving/unpublishing is
 * a destructive visibility change and stays behind the dedicated destructive
 * confirmation gate (AI-06), not the content-update path.
 */
export function normalizeAiProductUpdate(raw: unknown): AiProductUpdatePatch | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const patch: AiProductUpdatePatch = {};

  if (rec.title !== undefined) {
    const title = String(rec.title ?? '').trim().slice(0, 160);
    if (!title) return null;
    patch.title = title;
  }
  if (rec.subtitle !== undefined) {
    patch.subtitle = String(rec.subtitle ?? '').slice(0, 240);
  }
  if (rec.description !== undefined) {
    patch.description = String(rec.description ?? '').slice(0, 8000);
  }
  if (rec.priceCents !== undefined) {
    const n = Number(rec.priceCents);
    if (!Number.isFinite(n) || n < 0 || Math.round(n) > AI_PATCH_INT4_MAX) return null;
    patch.priceCents = Math.round(n);
  }
  if (rec.stockQty !== undefined) {
    const n = Number(rec.stockQty);
    if (!Number.isFinite(n) || n < 0 || Math.round(n) > AI_PATCH_INT4_MAX) return null;
    patch.stockQty = Math.round(n);
  }
  if (rec.fulfillmentType !== undefined) {
    if (rec.fulfillmentType !== 'physical' && rec.fulfillmentType !== 'digital' && rec.fulfillmentType !== 'service') {
      return null;
    }
    patch.fulfillmentType = rec.fulfillmentType;
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

export type AiProductTargetResolution =
  | { ok: true; product: { id: unknown; title: string } }
  | { ok: false; reason: 'not_found' | 'ambiguous' };

/**
 * Resolves which existing store product an AI update request targets.
 * Exact id match first (the planner sees real ids in the PRODUCTS list),
 * then a unique case-insensitive full-title match. Ambiguous title matches
 * refuse to guess rather than silently updating the wrong row.
 */
export function resolveAiProductTarget(
  raw: { productId?: unknown; title?: unknown },
  products: Array<{ id: unknown; title: unknown }>
): AiProductTargetResolution {
  if (raw.productId !== undefined && raw.productId !== null && String(raw.productId).length > 0) {
    const id = String(raw.productId);
    const match = products.find((p) => String(p.id) === id);
    if (match) return { ok: true, product: { id: match.id, title: String(match.title ?? '') } };
    return { ok: false, reason: 'not_found' };
  }
  const wanted = String(raw.title ?? '').trim().toLowerCase();
  if (!wanted) return { ok: false, reason: 'not_found' };
  const matches = products.filter((p) => String(p.title ?? '').trim().toLowerCase() === wanted);
  const first = matches[0];
  if (matches.length === 1 && first) {
    return { ok: true, product: { id: first.id, title: String(first.title ?? '') } };
  }
  return { ok: false, reason: matches.length === 0 ? 'not_found' : 'ambiguous' };
}

/**
 * Resolves inventory tracking defaults for Seller AI product creation.
 * Digital downloads and bookable services must not track physical stock qty
 * unless explicitly handled as physical goods.
 */
export function resolveAiProductDefaults(raw: {
  fulfillmentType?: unknown;
  stockQty?: unknown;
  priceCents?: unknown;
}): AiProductDefaults {
  const fulfillmentType =
    raw.fulfillmentType === 'digital' || raw.fulfillmentType === 'service'
      ? raw.fulfillmentType
      : 'physical';
  const trackInventory = fulfillmentType === 'physical';
  const parsedPrice = Number(raw.priceCents ?? 1999);
  const priceCents = Number.isFinite(parsedPrice)
    ? Math.max(100, Math.round(parsedPrice))
    : 1999;
  const parsedStock = Number(raw.stockQty ?? 25);
  const stockQty = trackInventory
    ? Number.isFinite(parsedStock)
      ? Math.max(0, Math.round(parsedStock))
      : 25
    : 0;

  return {
    fulfillmentType,
    trackInventory,
    stockQty,
    priceCents,
  };
}

/**
 * Appends clear failure diagnostics to Seller AI's reply when an intended
 * database persistence step failed, preventing silent data loss.
 */
export function appendPersistenceNotices(reply: string, notices: string[]): string {
  const cleanNotices = notices.map((n) => n.trim()).filter(Boolean);
  if (cleanNotices.length === 0) return reply;
  return `${reply}\n\nNote: ${cleanNotices.join(' ')}`;
}
