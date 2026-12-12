export interface OrderRestockItemLike {
  product_id?: unknown;
  variant_id?: unknown;
  quantity?: unknown;
  fulfillment_type?: unknown;
}

export interface PhysicalRestockArg {
  p_product_id: string;
  p_variant_id: string | null;
  p_quantity: number;
}

/**
 * Only `physical` order items with a finite positive quantity should return
 * stock via `restore_stock_atomic` on order cancel or return refund (SEC-10).
 * Digital downloads and service bookings must not increment physical stock.
 */
export function selectPhysicalRestockArgs(
  items: readonly OrderRestockItemLike[] | null | undefined
): PhysicalRestockArg[] {
  if (!Array.isArray(items)) return [];
  const out: PhysicalRestockArg[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const fulfillment = String(item.fulfillment_type ?? 'physical').trim().toLowerCase();
    if (fulfillment !== 'physical') continue;
    const productId =
      typeof item.product_id === 'string'
        ? item.product_id.trim()
        : String(item.product_id ?? '').trim();
    if (!productId) continue;
    const rawQty = Number(item.quantity ?? 0);
    if (!Number.isFinite(rawQty) || rawQty <= 0) continue;
    const qty = Math.floor(rawQty);
    if (qty <= 0) continue;
    const variantId =
      typeof item.variant_id === 'string' && item.variant_id.trim().length > 0
        ? item.variant_id.trim()
        : null;
    out.push({
      p_product_id: productId,
      p_variant_id: variantId,
      p_quantity: qty,
    });
  }
  return out;
}
