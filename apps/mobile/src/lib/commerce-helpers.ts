import { composeMobileStorefrontAst, createDefaultAst, type OrderStatus, type PageBuilderAST } from '@easyshop/shared';

export interface AppliedPromo {
  code: string;
  discountCents: number;
  type?: 'percentage' | 'fixed';
  value?: number;
}

export interface ServiceSlotValue {
  dayOfWeek?: number;
  date?: string;
  startTime: string;
  endTime: string;
  available: boolean;
}

export function toDiscountCodesPayload(
  appliedByStore: Record<string, AppliedPromo>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [storeId, promo] of Object.entries(appliedByStore)) {
    const code = promo?.code?.trim().toUpperCase();
    if (code) out[storeId] = code;
  }
  return out;
}

export function calculateAppliedDiscountTotal(
  appliedByStore: Record<string, AppliedPromo>,
  storeGroups: Array<{ store: { id: string }; subtotalCents: number }>
): number {
  let sum = 0;
  for (const group of storeGroups) {
    const promo = appliedByStore[group.store.id];
    if (!promo || promo.discountCents <= 0) continue;
    sum += Math.min(group.subtotalCents, Math.max(0, promo.discountCents));
  }
  return sum;
}

export function prunePromosForStores(
  prev: Record<string, AppliedPromo>,
  activeStoreIds: string[]
): Record<string, AppliedPromo> {
  const allowed = new Set(activeStoreIds);
  const next: Record<string, AppliedPromo> = {};
  for (const [storeId, promo] of Object.entries(prev)) {
    if (allowed.has(storeId) && promo?.code) {
      next[storeId] = promo;
    }
  }
  return next;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function formatServiceSlot(slot: Record<string, unknown> | ServiceSlotValue | null | undefined): string {
  if (!slot || typeof slot !== 'object') return '';
  const rec = slot as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof rec.date === 'string' && rec.date.trim()) {
    const dateStr = rec.date.trim();
    const parsed = new Date(`${dateStr}T12:00:00Z`);
    if (!Number.isNaN(parsed.getTime())) {
      parts.push(
        parsed.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          timeZone: 'UTC',
        })
      );
    } else {
      parts.push(dateStr);
    }
  } else if (typeof rec.dayOfWeek === 'number' && WEEKDAYS[rec.dayOfWeek]) {
    parts.push(`${WEEKDAYS[rec.dayOfWeek]}days`);
  }

  const start = typeof rec.startTime === 'string' ? rec.startTime.trim() : '';
  const end = typeof rec.endTime === 'string' ? rec.endTime.trim() : '';
  if (start && end) parts.push(`${start} – ${end}`);
  else if (start) parts.push(start);
  return parts.join(' · ');
}

export function addMinutesToTime(time: string, minutes: number): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return time;
  const total = (Number(match[1]) * 60 + Number(match[2]) + Math.round(minutes)) % 1440;
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function todayIsoDate(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function buildCustomServiceSlot(input: {
  date: string;
  startTime: string;
  durationMins?: number;
}): ServiceSlotValue | null {
  const date = input.date.trim();
  const startTime = input.startTime.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(startTime)) return null;
  const duration = Math.max(15, Math.min(1440, Math.round(input.durationMins ?? 60)));
  return {
    date,
    startTime: startTime.padStart(5, '0'),
    endTime: addMinutesToTime(startTime, duration),
    available: true,
  };
}

export function isOrderCancellable(status: OrderStatus | string): boolean {
  return status === 'pending' || status === 'confirmed' || status === 'processing';
}

// ---------------------------------------------------------------------------
// "Buy again" (Amazon order-detail pattern) — parity with the web reference
// implementation in apps/web/src/features/commerce/rebuy-helpers.ts.
// The mobile OrderDetailScreen re-adds each order item to the cart through
// CartContext.addItem, skipping items the store can no longer fulfil, and
// surfaces the same honest outcome summary the web page shows.
// ---------------------------------------------------------------------------

/**
 * Rebuild a bookable ServiceSlotValue from the raw slot stored on an order
 * item. Mirrors the web `toRebuyServiceSlot` exactly: keep the booked time so
 * "buy again" re-books the same slot, trim the strings, drop unknown keys and
 * default availability to true. A slot without BOTH a start and an end time is
 * not bookable, so it returns null and the item is simply re-added unslotted.
 * NOTE (documented nuance, mirrors web): a recurring dayOfWeek-only slot loses
 * its recurrence here — booked slots in practice carry a date.
 */
export function toRebuyServiceSlot(raw: Record<string, unknown> | null | undefined): ServiceSlotValue | null {
  if (!raw || typeof raw !== 'object') return null;
  const startTime = typeof raw.startTime === 'string' ? raw.startTime.trim() : '';
  const endTime = typeof raw.endTime === 'string' ? raw.endTime.trim() : '';
  if (!startTime || !endTime) return null;
  return {
    ...(typeof raw.date === 'string' && raw.date.trim() ? { date: raw.date.trim() } : {}),
    startTime,
    endTime,
    available: typeof raw.available === 'boolean' ? raw.available : true,
  };
}

/** Same four-branch summary as the web reference, byte-identical messages. */
export function summarizeRebuyOutcome(addedCount: number, skippedCount: number): {
  tone: 'success' | 'warning' | 'error';
  message: string;
} {
  if (addedCount === 0 && skippedCount === 0) {
    return { tone: 'warning', message: 'No items found in this order to re-add.' };
  }
  if (addedCount === 0 && skippedCount > 0) {
    return {
      tone: 'error',
      message: `${skippedCount} item${skippedCount === 1 ? '' : 's'} could not be added (unavailable or out of stock).`,
    };
  }
  if (skippedCount > 0) {
    return {
      tone: 'warning',
      message: `Added ${addedCount} item${addedCount === 1 ? '' : 's'} to cart; ${skippedCount} unavailable item${skippedCount === 1 ? '' : 's'} skipped.`,
    };
  }
  return {
    tone: 'success',
    message: `Added ${addedCount} item${addedCount === 1 ? '' : 's'} to your cart.`,
  };
}

export function getSellerNextOrderStatuses(
  status: OrderStatus | string
): Array<{ status: 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled'; label: string }> {
  switch (status) {
    case 'pending':
      return [
        { status: 'confirmed', label: 'Confirm' },
        { status: 'processing', label: 'Process' },
        { status: 'shipped', label: 'Mark Shipped' },
        { status: 'cancelled', label: 'Cancel' },
      ];
    case 'confirmed':
      return [
        { status: 'processing', label: 'Start Processing' },
        { status: 'shipped', label: 'Mark Shipped' },
        { status: 'cancelled', label: 'Cancel' },
      ];
    case 'processing':
      return [
        { status: 'shipped', label: 'Mark Shipped' },
        { status: 'cancelled', label: 'Cancel' },
      ];
    case 'shipped':
      return [{ status: 'delivered', label: 'Mark Delivered' }];
    default:
      return [];
  }
}

export interface RawAbandonedCartItemRow {
  id: string;
  cart_id?: string | null;
  quantity?: number | null;
  created_at?: string | null;
  products?: {
    id?: string;
    title?: string;
    price_cents?: number;
  } | null;
  carts?: {
    id?: string;
    user_id?: string | null;
    nudge_discount_code?: string | null;
    profiles?: {
      email?: string | null;
      full_name?: string | null;
    } | null;
  } | null;
}

export interface GroupedAbandonedCart {
  cartId: string;
  customerName: string;
  customerEmail: string | null;
  nudgeDiscountCode: string | null;
  createdAt: string;
  itemCount: number;
  totalCents: number;
  items: Array<{ id: string; title: string; quantity: number; priceCents: number }>;
}

export function groupAbandonedCarts(rows: RawAbandonedCartItemRow[]): GroupedAbandonedCart[] {
  const byCart = new Map<string, GroupedAbandonedCart>();
  for (const row of rows) {
    const cartId = String(row.cart_id || row.carts?.id || '').trim();
    if (!cartId) continue;

    const existing = byCart.get(cartId);
    const qty = Math.max(1, Number(row.quantity ?? 1));
    const priceCents = Math.max(0, Number(row.products?.price_cents ?? 0));
    const title = String(row.products?.title ?? 'Cart item');
    const profile = row.carts?.profiles ?? null;

    if (!existing) {
      byCart.set(cartId, {
        cartId,
        customerName: profile?.full_name?.trim() || profile?.email?.trim() || `Shopper ${cartId.slice(0, 6)}`,
        customerEmail: profile?.email?.trim() || null,
        nudgeDiscountCode: row.carts?.nudge_discount_code ?? null,
        createdAt: String(row.created_at ?? ''),
        itemCount: qty,
        totalCents: priceCents * qty,
        items: [{ id: row.id, title, quantity: qty, priceCents }],
      });
    } else {
      existing.itemCount += qty;
      existing.totalCents += priceCents * qty;
      existing.items.push({ id: row.id, title, quantity: qty, priceCents });
    }
  }
  return [...byCart.values()];
}

export interface MobileStoreTemplate {
  id: string;
  name: string;
  categoryId: string;
  badge: string;
  primaryColor: string;
  accentColor: string;
  heroSubheadline: string;
}

export const MOBILE_STORE_TEMPLATES: MobileStoreTemplate[] = [
  {
    id: 'minimal-editorial',
    name: 'Minimal Editorial',
    categoryId: 'other-general',
    badge: 'Universal Flagship',
    primaryColor: '#111827',
    // Universal flagship carries the platform brand accent (the reference-pack
    // soft indigo — see apps/mobile theme.ts and web globals.css). The
    // vertical-specific templates below keep their own expressive brand
    // colors by design.
    accentColor: '#717FE0',
    heroSubheadline: 'Curated essentials crafted with transparent pricing and instant Store AI help.',
  },
  {
    id: 'fashion-atelier',
    name: 'Atelier Lookbook',
    categoryId: 'fashion-apparel',
    badge: 'Fashion & Apparel',
    primaryColor: '#1C1917',
    accentColor: '#B45309',
    heroSubheadline: 'Seasonal silhouettes, tailored fits, and responsibly sourced fabrics.',
  },
  {
    id: 'tech-obsidian',
    name: 'Obsidian Hardware',
    categoryId: 'electronics-tech',
    badge: 'Electronics & Tech',
    primaryColor: '#0F172A',
    accentColor: '#2563EB',
    heroSubheadline: 'Precision-engineered hardware with verified specs and live compatibility guidance.',
  },
  {
    id: 'beauty-botanical',
    name: 'Botanical Apothecary',
    categoryId: 'beauty-personal-care',
    badge: 'Beauty & Care',
    primaryColor: '#3B2F2F',
    accentColor: '#BE185D',
    heroSubheadline: 'Clean formulations designed for daily rituals and glowing skin.',
  },
  {
    id: 'wellness-studio',
    name: 'Calm Studio Booking',
    categoryId: 'services-consulting',
    badge: 'Services & Booking',
    primaryColor: '#064E3B',
    accentColor: '#0D9488',
    heroSubheadline: 'Book tailored 1-on-1 sessions and expert consultations in seconds.',
  },
  {
    id: 'b2b-industrial',
    name: 'Enterprise Wholesale',
    categoryId: 'b2b-wholesale',
    badge: 'B2B & Wholesale',
    primaryColor: '#1E293B',
    accentColor: '#EA580C',
    heroSubheadline: 'Volume-tiered pricing, dedicated quotes, and reliable commercial fulfillment.',
  },
  {
    id: 'digital-creator',
    name: 'Creator Digital Vault',
    categoryId: 'digital-media',
    badge: 'Digital Downloads',
    primaryColor: '#312E81',
    accentColor: '#7C3AED',
    heroSubheadline: 'Instant digital toolkits, templates, and resources delivered upon checkout.',
  },
  {
    id: 'food-artisan',
    name: 'Artisan Pantry',
    categoryId: 'food-beverage',
    badge: 'Food & Beverage',
    primaryColor: '#431407',
    accentColor: '#D97706',
    heroSubheadline: 'Small-batch roasts, pantry staples, and fresh local deliveries.',
  },
];

export function getMobileTemplatesForCategory(categoryId?: string | null): MobileStoreTemplate[] {
  if (!categoryId) return MOBILE_STORE_TEMPLATES;
  const exact = MOBILE_STORE_TEMPLATES.filter((t) => t.categoryId === categoryId);
  const rest = MOBILE_STORE_TEMPLATES.filter((t) => t.categoryId !== categoryId);
  return [...exact, ...rest];
}

export function buildMobileTemplateAst(input: {
  templateId: string;
  storeName: string;
  tagline?: string;
}): PageBuilderAST {
  const tpl =
    MOBILE_STORE_TEMPLATES.find((t) => t.id === input.templateId) ?? MOBILE_STORE_TEMPLATES[0]!;
  const base = createDefaultAst({
    storeName: input.storeName,
    tagline: input.tagline?.trim() || tpl.heroSubheadline,
    templateId: tpl.id,
    primaryColor: tpl.primaryColor,
    accentColor: tpl.accentColor,
  });
  // Owner directives (c)+(d): compose the per-template layout DNA + the
  // commerce-essential trio instead of publishing the identical skeleton
  // for every template (mobile parity with web #459/#461, at mobile
  // fidelity, under the same honest-composition rules).
  return composeMobileStorefrontAst(base, {
    templateId: tpl.id,
    categoryId: tpl.categoryId,
  });
}

export function pickDefaultSavedAddress<T extends { isDefault?: boolean; id?: string; label?: string }>(
  addresses: T[] | null | undefined
): T | undefined {
  if (!Array.isArray(addresses) || addresses.length === 0) return undefined;
  return addresses.find((addr) => addr.isDefault === true) ?? addresses[0];
}

export function sanitizeCartQuantity(nextQty: number): number {
  if (!Number.isFinite(nextQty)) return 0;
  return Math.max(0, Math.floor(nextQty));
}

export function computeCartSignature(
  items: Array<{
    id?: string;
    productId: string;
    variantId?: string | null;
    quantity: number;
    serviceSlot?: Record<string, unknown> | null;
  }>
): string {
  if (!Array.isArray(items) || items.length === 0) return 'empty';
  return items
    .map((item) => {
      const slot = item.serviceSlot
        ? `${String(item.serviceSlot.date ?? '')}:${String(item.serviceSlot.startTime ?? '')}-${String(item.serviceSlot.endTime ?? '')}`
        : '';
      return `${item.productId}|${item.variantId ?? ''}|${item.quantity}|${slot}`;
    })
    .sort()
    .join(';');
}

export interface MobileUpsellCandidate {
  id: string;
  storeId: string;
  slug: string;
  title: string;
  priceCents: number;
  images: string[];
  fulfillmentType: 'physical' | 'digital' | 'service';
  trackInventory: boolean;
  stockQty: number;
  status?: string;
}

export function selectMobileUpsellSeeds(
  groups: Array<{
    store: { id: string; name: string };
    items: Array<{ productId: string; product: { slug?: string } }>;
  }>
): Array<{ storeId: string; storeName: string; seedSlugOrId: string }> {
  const out: Array<{ storeId: string; storeName: string; seedSlugOrId: string }> = [];
  for (const group of groups) {
    const first = group.items[0];
    if (!first) continue;
    const seed = (first.product.slug || first.productId || '').trim();
    if (!seed) continue;
    out.push({ storeId: group.store.id, storeName: group.store.name, seedSlugOrId: seed });
  }
  return out;
}

export function isDirectMobileUpsellAddEligible(prod: MobileUpsellCandidate): boolean {
  if (prod.status && prod.status !== 'active') return false;
  if (prod.trackInventory && prod.stockQty <= 0) return false;
  return prod.fulfillmentType !== 'service';
}

export function pickMobileCartUpsells<T extends MobileUpsellCandidate>(input: {
  storeId: string;
  cartProductIds: ReadonlySet<string>;
  candidates: T[];
  limit?: number;
}): { items: T[]; sameStoreOnly: boolean } {
  const limit = Math.max(1, Math.min(input.limit ?? 3, 6));
  const seen = new Set<string>();
  const eligible: T[] = [];
  for (const prod of input.candidates) {
    if (!prod || !prod.id) continue;
    if (seen.has(prod.id) || input.cartProductIds.has(prod.id)) continue;
    if (prod.status && prod.status !== 'active') continue;
    if (prod.trackInventory && prod.stockQty <= 0) continue;
    seen.add(prod.id);
    eligible.push(prod);
  }
  const sameStore = eligible.filter((p) => p.storeId === input.storeId);
  if (sameStore.length > 0) {
    return { items: sameStore.slice(0, limit), sameStoreOnly: true };
  }
  return { items: eligible.slice(0, limit), sameStoreOnly: false };
}

// ---------------------------------------------------------------------------
// Order status timeline (parity with web PR #75 / migration 2005)
// ---------------------------------------------------------------------------

/** Row shape returned by GET /orders/:orderId -> statusHistory. */
export interface OrderStatusEventRow {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  note: string;
  createdAt: string;
}

export interface OrderTimelineEntry {
  id: string;
  label: string;
  detail: string;
  createdAt: string;
}

/**
 * Normalize the server's order_status_events into display entries.
 * When the events table is missing (pre-migration deploys degrade to an empty
 * list) we synthesize a single entry from the order's current status so the
 * timeline never renders as an empty, broken-looking block.
 */
export function buildOrderTimeline(
  rows: OrderStatusEventRow[] | undefined | null,
  orderStatus: string
): OrderTimelineEntry[] {
  const events = (Array.isArray(rows) ? rows : []).filter(
    (r) => r && typeof r.toStatus === 'string' && r.toStatus.length > 0
  );
  if (events.length === 0) {
    return orderStatus ? [{ id: 'current', label: orderStatus, detail: '', createdAt: '' }] : [];
  }
  return events.map((r) => ({
    id: r.id,
    label: r.fromStatus ? `${r.fromStatus} → ${r.toStatus}` : r.toStatus,
    detail: typeof r.note === 'string' ? r.note : '',
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : '',
  }));
}

// ---------------------------------------------------------------------------
// Storefront contents (announcements / policies / custom pages) — parity with
// the web StorefrontRenderer, which renders up to 6 of these as cards.
// ---------------------------------------------------------------------------

export interface StoreContentRow {
  id?: string;
  kind?: string;
  title?: string;
  body?: string;
}

export interface MobileStoreContentCard {
  id: string;
  kind: string;
  title: string;
  body: string;
}

const CONTENT_KINDS = new Set(['media', 'announcement', 'policy', 'page']);

/**
 * Normalize the raw store_contents rows returned by GET /stores/:slug into
 * display cards. The server already filters to published rows and caps at 30;
 * we mirror the web renderer's cap of 6 and drop malformed rows so the
 * storefront never crashes on seller input.
 */
export function pickMobileStoreContents(
  rows: StoreContentRow[] | undefined | null,
  limit = 6
): MobileStoreContentCard[] {
  const out: MobileStoreContentCard[] = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== 'object') continue;
    const kind = typeof row.kind === 'string' && CONTENT_KINDS.has(row.kind) ? row.kind : '';
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    if (!kind || !title) continue;
    out.push({
      id: typeof row.id === 'string' && row.id ? row.id : `${kind}:${title}`,
      kind,
      title,
      body: typeof row.body === 'string' ? row.body : '',
    });
    if (out.length >= limit) break;
  }
  return out;
}
