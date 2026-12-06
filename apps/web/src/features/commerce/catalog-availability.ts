import type { ProductDTO } from '@easyshop/shared';

type AvailabilityProduct = Pick<ProductDTO, 'fulfillmentType' | 'stockQty' | 'trackInventory'>;

/**
 * Only products with tracked inventory can become out-of-stock at zero stock.
 * Digital downloads, bookable services, and untracked catalog items remain purchasable.
 */
export function isProductUnavailable(product: AvailabilityProduct): boolean {
  return Boolean(product.trackInventory) && Number(product.stockQty ?? 0) <= 0;
}

export function availabilityLabel(product: AvailabilityProduct): string {
  if (isProductUnavailable(product)) return 'Out of stock';
  if (product.fulfillmentType === 'digital') return 'Instant digital download';
  if (product.fulfillmentType === 'service') return 'Bookable service';
  if (product.trackInventory) return `${product.stockQty} available`;
  return 'In stock';
}

/**
 * Resolves effective stock for a cart line, preferring the selected variant's
 * inventory count when a variant is present.
 */
export function resolveCartLineStock(item: {
  product: Pick<ProductDTO, 'stockQty' | 'trackInventory'>;
  variant?: { stockQty: number } | null;
}): {
  trackInventory: boolean;
  availableStock: number;
  outOfStock: boolean;
  maxQuantity: number;
} {
  const trackInventory = Boolean(item.product.trackInventory);
  const rawStock = item.variant != null ? item.variant.stockQty : item.product.stockQty;
  const parsed = Number(rawStock ?? 0);
  const availableStock = Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  const outOfStock = trackInventory && availableStock <= 0;
  const maxQuantity = trackInventory && availableStock > 0 ? Math.min(999, availableStock) : 999;
  return { trackInventory, availableStock, outOfStock, maxQuantity };
}
