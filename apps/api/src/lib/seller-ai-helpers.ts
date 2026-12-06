export interface AiProductDefaults {
  fulfillmentType: 'physical' | 'digital' | 'service';
  trackInventory: boolean;
  stockQty: number;
  priceCents: number;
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
