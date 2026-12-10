import type { PdpQnaDTO, ProductDTO } from '@easyshop/shared';

// Presentational view-model for the PDP Q&A section. The wire contract lives
// in @easyshop/shared (PdpQnaDTO) since baseline F3 (maintainer); this local type is
// only what ProductDetail renders.
export interface PdpMappedQuestion {
  id: string;
  question: string;
  answer: string | null;
  answeredByAi?: boolean;
  askedByName?: string;
  createdAt: string;
}

export function mapApiQnaToPdp(rows: PdpQnaDTO[]): PdpMappedQuestion[] {
  return rows.map((q) => ({
    id: q.id,
    question: q.question,
    answer: q.answer ?? null,
    // 'store_ai' is the value the DB CHECK constraint (and the API) uses for
    // Store AI answers — an earlier version compared against 'ai', which
    // never matched, so the "Store AI" badge could not render (baseline F3).
    answeredByAi: q.answeredBy === 'store_ai',
    createdAt: q.createdAt,
  }));
}

export function resolveActiveStockQty(
  product: Pick<ProductDTO, 'stockQty' | 'trackInventory'>,
  selectedVariant: { stockQty: number } | null,
): number {
  if (!product.trackInventory) return 99;
  if (selectedVariant) return Math.max(0, selectedVariant.stockQty);
  return Math.max(0, product.stockQty);
}

export function isProductPurchasable(
  product: Pick<ProductDTO, 'fulfillmentType' | 'stockQty' | 'trackInventory'>,
  selectedVariant: { stockQty: number } | null,
  selectedSlot: { startTime: string; endTime: string } | null,
): { purchasable: boolean; reason: string | null } {
  if (product.trackInventory && resolveActiveStockQty(product, selectedVariant) <= 0) {
    return { purchasable: false, reason: 'Out of stock' };
  }
  if (product.fulfillmentType === 'service' && !selectedSlot) {
    return { purchasable: false, reason: 'Choose an available time slot' };
  }
  return { purchasable: true, reason: null };
}

export function parseTargetPriceCents(rawDollars: string): number | undefined {
  const trimmed = rawDollars.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  return Math.round(num * 100);
}
