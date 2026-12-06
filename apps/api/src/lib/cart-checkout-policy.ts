export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/**
 * Canonical string key for a service booking slot so cart-item matching
 * treats `{ date, start, end }` identically regardless of JSON key ordering.
 */
export function serviceSlotKey(slot: unknown): string {
  if (!slot || typeof slot !== 'object' || Array.isArray(slot)) return '';
  const rec = slot as Record<string, unknown>;
  const date = typeof rec.date === 'string' ? rec.date.trim() : '';
  const day = typeof rec.dayOfWeek === 'number' && Number.isFinite(rec.dayOfWeek) ? String(rec.dayOfWeek) : '';
  const start =
    typeof rec.startTime === 'string'
      ? rec.startTime.trim()
      : typeof rec.start === 'string'
        ? rec.start.trim()
        : '';
  const end =
    typeof rec.endTime === 'string'
      ? rec.endTime.trim()
      : typeof rec.end === 'string'
        ? rec.end.trim()
        : '';
  if (!date && !day && !start && !end) return '';
  return `${date}|${day}|${start}|${end}`;
}

export function resolveAvailableStock(
  productStockQty: unknown,
  variantStockQty: unknown | null | undefined,
  hasVariant: boolean
): number {
  const raw = hasVariant ? variantStockQty : productStockQty;
  const parsed = Number(raw ?? 0);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

export function checkInventoryLimit(input: {
  trackInventory: boolean;
  availableStock: number;
  requestedQty: number;
}): { ok: boolean; availableStock: number } {
  if (!input.trackInventory) {
    return { ok: true, availableStock: input.availableStock };
  }
  return {
    ok: input.availableStock >= input.requestedQty,
    availableStock: input.availableStock,
  };
}

export function computeMergedCartQuantity(input: {
  existingQty: number;
  incomingQty: number;
  trackInventory: boolean;
  availableStock: number;
  maxPerLine?: number;
}): number {
  const maxPerLine = input.maxPerLine ?? 999;
  const existing = Math.max(0, Math.floor(input.existingQty));
  const incoming = Math.max(0, Math.floor(input.incomingQty));
  const combined = Math.min(maxPerLine, existing + incoming);

  if (!input.trackInventory) {
    return combined;
  }

  const cap = Math.max(0, Math.floor(input.availableStock));
  if (existing > 0) {
    return Math.min(maxPerLine, Math.max(existing, Math.min(combined, cap)));
  }
  return Math.min(combined, cap);
}

export interface CartCheckoutLineLike {
  products?: Record<string, unknown> | null;
  stores?: Record<string, unknown> | null;
}

export function findUnavailableCartItem(
  cartItems: CartCheckoutLineLike[]
): { title: string; reason: 'inactive_product' | 'inactive_store' } | null {
  for (const ci of cartItems) {
    const p = ci.products ?? null;
    const s = ci.stores ?? null;
    const title = typeof p?.title === 'string' && p.title.trim() ? p.title : 'An item in your cart';
    if (!p || p.status !== 'active') {
      return { title, reason: 'inactive_product' };
    }
    if (!s || s.status !== 'active') {
      return { title, reason: 'inactive_store' };
    }
  }
  return null;
}

export function unwrapJoinedRecord(value: unknown): Record<string, unknown> | null {
  if (!value) return null;
  if (Array.isArray(value)) {
    const first = value[0];
    return first && typeof first === 'object' && !Array.isArray(first) ? (first as Record<string, unknown>) : null;
  }
  return typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

export interface CartLineValidationInput {
  product_id?: unknown;
  variant_id?: unknown;
  quantity?: unknown;
  service_slot?: unknown;
  products?: unknown;
  product_variants?: unknown;
  stores?: unknown;
}

export function validateShippingAddressFields(
  address: Record<string, unknown> | null | undefined
): string | null {
  if (!address || typeof address !== 'object' || Array.isArray(address)) {
    return 'Shipping address is required for physical items';
  }
  const str = (key: string) => (typeof address[key] === 'string' ? address[key].trim() : '');
  if (!str('recipientName')) return 'Recipient name is required in shipping address';
  if (str('phone').length < 4) return 'Valid phone number is required in shipping address';
  if (str('line1').length < 2) return 'Street address (line 1) is required';
  if (!str('city')) return 'City is required in shipping address';
  if (!str('postalCode')) return 'Postal code is required in shipping address';
  if (str('country').length < 2) return 'Country is required in shipping address';
  return null;
}

export function validateCartLinesBeforeCheckout(
  cartItems: CartLineValidationInput[]
): { ok: true } | { ok: false; status: 400 | 409; code: string; message: string } {
  const normalizedForAvailability: CartCheckoutLineLike[] = cartItems.map((ci) => ({
    products: unwrapJoinedRecord(ci.products),
    stores: unwrapJoinedRecord(ci.stores),
  }));
  const unavailable = findUnavailableCartItem(normalizedForAvailability);
  if (unavailable) {
    return {
      ok: false,
      status: 409,
      code: 'PRODUCT_UNAVAILABLE',
      message: `"${unavailable.title}" is no longer available for checkout. Please remove it from your cart.`,
    };
  }

  const aggregatedStockDemand = new Map<
    string,
    { requestedQty: number; availableStock: number; title: string }
  >();

  for (const ci of cartItems) {
    const product = unwrapJoinedRecord(ci.products);
    const variant = unwrapJoinedRecord(ci.product_variants);
    const title =
      typeof product?.title === 'string' && product.title.trim() ? product.title : 'An item';

    if (ci.variant_id && (!variant || variant.is_active === false)) {
      return {
        ok: false,
        status: 409,
        code: 'PRODUCT_UNAVAILABLE',
        message: `Selected option for "${title}" is no longer available. Please remove it from your cart.`,
      };
    }

    const fulfillmentType = String(product?.fulfillment_type ?? 'physical');
    if (fulfillmentType === 'service' && !serviceSlotKey(ci.service_slot)) {
      return {
        ok: false,
        status: 400,
        code: 'SERVICE_SLOT_REQUIRED',
        message: `Please choose a booking date and time for "${title}" before checkout.`,
      };
    }

    const qtyRaw = Number(ci.quantity ?? 0);
    if (!Number.isFinite(qtyRaw) || qtyRaw < 1) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_QUANTITY',
        message: `Invalid quantity for "${title}".`,
      };
    }

    const trackInventory = Boolean(product?.track_inventory ?? true);
    if (fulfillmentType === 'physical' && trackInventory) {
      const productId = String(ci.product_id ?? product?.id ?? '');
      const variantId = ci.variant_id ? String(ci.variant_id) : '';
      const key = `${productId}::${variantId}`;
      const availableStock = resolveAvailableStock(
        product?.stock_qty,
        variant?.stock_qty,
        Boolean(ci.variant_id)
      );
      const prev = aggregatedStockDemand.get(key);
      const nextRequested = (prev?.requestedQty ?? 0) + Math.floor(qtyRaw);
      aggregatedStockDemand.set(key, {
        requestedQty: nextRequested,
        availableStock,
        title,
      });
    }
  }

  for (const demand of aggregatedStockDemand.values()) {
    if (demand.requestedQty > demand.availableStock) {
      return {
        ok: false,
        status: 409,
        code: 'INSUFFICIENT_STOCK',
        message:
          demand.availableStock <= 0
            ? `"${demand.title}" is out of stock. Please remove it from your cart.`
            : `Only ${demand.availableStock} left in stock for "${demand.title}".`,
      };
    }
  }

  return { ok: true };
}
