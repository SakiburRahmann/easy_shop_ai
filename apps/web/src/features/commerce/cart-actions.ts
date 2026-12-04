import type { CartItemDTO } from '@easyshop/shared';
import type { CartServiceSlot } from './components/service-slot-picker';

export interface CartMutationDeps {
  addItem: (input: {
    productId: string;
    variantId?: string | null;
    quantity?: number;
    serviceSlot?: { date?: string; startTime: string; endTime: string; available: boolean } | null;
  }) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
}

/**
 * The booked time is part of a cart line, and the cart API only exposes
 * add / update-quantity / remove. Changing a slot therefore replaces the line:
 * remove it, then add the same product with the new slot. If the add fails the
 * unslotted line is restored, so the shopper never silently loses an item.
 */
export async function replaceItemSlot(deps: CartMutationDeps, item: CartItemDTO, slot: CartServiceSlot | null): Promise<void> {
  await deps.removeItem(item.id);
  try {
    await deps.addItem({
      productId: item.productId,
      variantId: item.variantId,
      quantity: item.quantity,
      serviceSlot: slot
        ? { date: slot.date, startTime: slot.startTime, endTime: slot.endTime, available: slot.available }
        : null,
    });
  } catch (err) {
    try {
      await deps.addItem({ productId: item.productId, variantId: item.variantId, quantity: item.quantity, serviceSlot: null });
    } catch {
      // The restore is best effort; the original error is the one to report.
    }
    throw err;
  }
}

/** Only open links the server produced and that point at http(s) resources. */
export function safeHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}
