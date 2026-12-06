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
