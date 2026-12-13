import type { PdpQnaDTO, PdpShippingEstimateDTO, ProductDTO } from '@easyshop/shared';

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

export interface PdpShippingEstimateLines {
  /** Lead-time line, e.g. "Ships in 3-5 business days". Always present. */
  shipsIn: string;
  /** Optional free-shipping line, e.g. "Free shipping over $75". */
  freeShippingOver?: string;
  /** Optional flat-rate line, e.g. "Shipping from $4.99". */
  shippingFrom?: string;
}

/**
 * Builds the PDP shipping-estimate lines from the store's default shipping
 * profile (RFC 006). Guards against hostile/profile-authored garbage: negative
 * cents collapse to "free", non-finite values are dropped, and the lead-time
 * text is capped so a stray oversized profile field cannot wreck the buy box.
 * Only meaningful for physical products — callers must not invoke it otherwise.
 */
export function buildPdpShippingEstimateLines(
  estimate: Pick<PdpShippingEstimateDTO, 'estimatedDays' | 'freeShippingThresholdCents' | 'flatRateCents'>,
  formatMoney: (cents: number, currency?: string | null) => string,
  currency?: string | null,
): PdpShippingEstimateLines {
  const days = (estimate.estimatedDays ?? '').trim().slice(0, 60);
  const lines: PdpShippingEstimateLines = {
    shipsIn: days ? `Ships in ${days}` : 'Ships soon',
  };

  const threshold = estimate.freeShippingThresholdCents;
  if (typeof threshold === 'number' && Number.isFinite(threshold)) {
    if (threshold <= 0) {
      lines.freeShippingOver = 'Free shipping';
    } else {
      lines.freeShippingOver = `Free shipping over ${formatMoney(Math.round(threshold), currency)}`;
    }
  }

  const flat = estimate.flatRateCents;
  if (typeof flat === 'number' && Number.isFinite(flat) && flat > 0) {
    // Flat rate only matters while the threshold is not met; when free shipping
    // exists, the threshold line already implies the cheaper outcome.
    if (!(typeof threshold === 'number' && Number.isFinite(threshold) && threshold > 0)) {
      lines.shippingFrom = `Shipping from ${formatMoney(Math.round(flat), currency)}`;
    }
  }

  return lines;
}
