import type { ProductDTO } from '@easyshop/shared';

export interface ApiQnaRow {
  id: string;
  question: string;
  answer: string | null;
  answeredBy?: string | null;
  answeredByAi?: boolean;
  askedByName?: string;
  createdAt: string;
}

export interface PdpMappedQuestion {
  id: string;
  question: string;
  answer: string | null;
  answeredByAi?: boolean;
  askedByName?: string;
  createdAt: string;
}

export function mapApiQnaToPdp(rows: ApiQnaRow[]): PdpMappedQuestion[] {
  return rows.map((q) => ({
    id: q.id,
    question: q.question,
    answer: q.answer ?? null,
    answeredByAi:
      typeof q.answeredByAi === 'boolean' ? q.answeredByAi : q.answeredBy === 'ai',
    askedByName: q.askedByName,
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
