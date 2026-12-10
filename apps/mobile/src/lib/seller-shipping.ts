/**
 * Markets, Shipping & Tax — seller-shipping contract.
 *
 * Parity source: the web seller module `MarketsShippingModule`
 * (apps/web/src/components/seller/SellerCommerceModules.tsx §5) and its
 * helpers in apps/web/src/lib/seller-studio-helpers.ts (`clampShippingProfile`,
 * `formatTaxBpsPercent`) + apps/web/src/lib/studio-api.ts
 * (`ShippingProfileDTO`, `mapShippingRow`). This module mirrors those
 * behaviors exactly so mobile and web can never disagree on the same
 * shipping profile, and so the PUT payload matches the API's
 * `UpsertShippingProfileSchema` (packages/shared/src/schemas.ts) — the
 * schema's z.defaults are the web defaults below.
 */

export interface ShippingProfileDTO {
  id?: string;
  storeId?: string;
  name: string;
  region: string;
  flatRateCents: number;
  freeShippingThresholdCents: number | null;
  localPickupEnabled: boolean;
  estimatedDays: string;
  taxRateBps: number;
}

/** Web parity: `mapShippingRow(undefined)` fallback + UpsertShippingProfileSchema z.defaults. */
export const DEFAULT_SHIPPING_PROFILE: ShippingProfileDTO = {
  name: 'Standard Shipping',
  region: 'GLOBAL',
  flatRateCents: 0,
  freeShippingThresholdCents: null,
  localPickupEnabled: false,
  estimatedDays: '3-5 business days',
  taxRateBps: 0,
};

function num(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function str(v: unknown, fallback: string): string {
  const s = v == null ? '' : String(v).trim();
  return s.length > 0 ? s : fallback;
}

/**
 * GET /seller/stores/:id/shipping returns the raw `shipping_profiles` rows
 * (snake_case) ordered by is_default; web takes the first row and maps it.
 * Accepts an array, a single row, or nothing — same contract as
 * web's `getShipping`.
 */
export function mapShippingProfileRow(raw: unknown): ShippingProfileDTO {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (!first || typeof first !== 'object') return { ...DEFAULT_SHIPPING_PROFILE };
  const s = first as Record<string, unknown>;
  return {
    id: s.id != null ? String(s.id) : undefined,
    storeId: s.store_id != null ? String(s.store_id) : s.storeId != null ? String(s.storeId) : undefined,
    name: str(s.name, DEFAULT_SHIPPING_PROFILE.name),
    region: str(s.region, DEFAULT_SHIPPING_PROFILE.region),
    flatRateCents: num(s.flatRateCents ?? s.flat_rate_cents, 0),
    freeShippingThresholdCents:
      s.freeShippingThresholdCents != null
        ? num(s.freeShippingThresholdCents, 0)
        : s.free_shipping_threshold_cents != null
          ? num(s.free_shipping_threshold_cents, 0)
          : null,
    localPickupEnabled: Boolean(s.localPickupEnabled ?? s.local_pickup_enabled ?? false),
    estimatedDays: str(s.estimatedDays ?? s.estimated_days, DEFAULT_SHIPPING_PROFILE.estimatedDays),
    taxRateBps: num(s.taxRateBps ?? s.tax_rate_bps, 0),
  };
}

/** Web parity port of `clampShippingProfile` (seller-studio-helpers.ts). */
export function clampShippingProfile(profile: ShippingProfileDTO): ShippingProfileDTO {
  const flatRateCents = Math.max(0, Math.round(num(profile.flatRateCents, 0)));
  const freeShippingThresholdCents =
    profile.freeShippingThresholdCents == null
      ? null
      : Math.max(0, Math.round(num(profile.freeShippingThresholdCents, 0)));
  const taxRateBps = Math.max(0, Math.min(5000, Math.round(num(profile.taxRateBps, 0))));
  return {
    ...profile,
    name: profile.name.trim() || 'Standard Shipping',
    region: profile.region.trim() || 'Domestic',
    estimatedDays: profile.estimatedDays.trim() || '3–5 business days',
    flatRateCents,
    freeShippingThresholdCents,
    taxRateBps,
  };
}

/** Web parity port of `formatTaxBpsPercent` (seller-studio-helpers.ts). */
export function formatTaxBpsPercent(bps: number): string {
  const clamped = Math.max(0, Math.min(5000, Math.round(num(bps, 0))));
  return `${(clamped / 100).toFixed(2)}%`;
}

/**
 * Web parity of the module's "Checkout Calculation Preview" copy:
 * `Shoppers in REGION pay X shipping (DAYS) and Y tax. Free shipping unlocks
 * at Z. Local pickup enabled.` — money formatting is injected so the caller
 * uses the store's currency.
 */
export function buildCheckoutPreviewSentence(
  profile: ShippingProfileDTO,
  formatCents: (cents: number) => string
): string {
  const clamped = clampShippingProfile(profile);
  const parts: string[] = [
    `Shoppers in ${clamped.region || 'GLOBAL'} pay ${formatCents(clamped.flatRateCents)} shipping (${clamped.estimatedDays}) and ${formatTaxBpsPercent(clamped.taxRateBps)} tax.`,
  ];
  if (clamped.freeShippingThresholdCents) {
    parts.push(`Free shipping unlocks at ${formatCents(clamped.freeShippingThresholdCents)}.`);
  }
  if (clamped.localPickupEnabled) parts.push('Local pickup enabled.');
  return parts.join(' ');
}

/**
 * PUT /seller/stores/:id/shipping body — the API parses
 * `UpsertShippingProfileSchema` (camelCase, non-null threshold fields).
 * Null threshold is dropped so the schema default (0) applies; the API
 * stores `free_shipping_threshold_cents: null` when the field is absent,
 * matching web's `sellerApi.upsertShipping(store.id, normalized)` which
 * sends the clamped DTO as-is.
 */
export function toUpsertPayload(profile: ShippingProfileDTO): Record<string, unknown> {
  const clamped = clampShippingProfile(profile);
  return {
    name: clamped.name,
    region: clamped.region,
    flatRateCents: clamped.flatRateCents,
    freeShippingThresholdCents: clamped.freeShippingThresholdCents,
    localPickupEnabled: clamped.localPickupEnabled,
    estimatedDays: clamped.estimatedDays,
    taxRateBps: clamped.taxRateBps,
  };
}
