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
