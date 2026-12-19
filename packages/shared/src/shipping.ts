/**
 * G1-SHARED ARCH-05 — canonical seller shipping-profile contracts.
 *
 * ONE home for the shipping normalization that previously lived as two
 * hand-maintained mirrors: `apps/web/src/lib/seller-studio-helpers.ts`
 * (clampShippingProfile / formatTaxBpsPercent) + `apps/web/src/lib/studio-api.ts`
 * (ShippingProfileDTO / mapShippingRow), and `apps/mobile/src/lib/seller-shipping.ts`
 * which duplicated all of them with tests asserting "mirrors web".
 *
 * The wire contract is `UpsertShippingProfileSchema` (schemas.ts) — its
 * z.defaults are exactly `DEFAULT_SHIPPING_PROFILE` below, and
 * `toUpsertPayload(clamp(profile))` output parses against that schema (pinned
 * by shipping.test.ts), so web/mobile PUT bodies can never disagree with the
 * API again.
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

/** `mapShippingProfileRow(undefined)` fallback + UpsertShippingProfileSchema z.defaults
 *  (the schema's threshold field is `.nullable().optional()` — null at the API layer). */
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
 * Row → DTO mapper for GET /seller/stores/:id/shipping. Accepts the raw
 * `shipping_profiles` row list (snake_case, ordered by is_default), a single
 * row, or nothing — the same shapes web's `getShipping` and the mobile
 * Markets/Shipping screen receive. camelCase keys are accepted too so the
 * mapper is round-trip safe on already-mapped input. Non-finite numbers and
 * empty strings fall back to defaults instead of poisoning the DTO with NaN.
 */
export function mapShippingProfileRow(raw: unknown): ShippingProfileDTO {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (!first || typeof first !== 'object') return { ...DEFAULT_SHIPPING_PROFILE };
  const s = first as Record<string, unknown>;
  return {
    id: s.id != null ? String(s.id) : undefined,
    storeId:
      s.store_id != null ? String(s.store_id) : s.storeId != null ? String(s.storeId) : undefined,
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

/**
 * Clamp a profile into the API's accepted envelope (UpsertShippingProfileSchema
 * bounds). Trimmed-string fallbacks are the product defaults, NOT silent
 * rewrites of meaningful seller input: empty name/region/eta collapse to the
 * same strings the API schema would default to. taxRateBps is capped at 5000
 * bps (50%) — the schema max.
 */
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

/** Tax basis points → honest percent label, same clamp as the profile envelope. */
export function formatTaxBpsPercent(bps: number): string {
  const clamped = Math.max(0, Math.min(5000, Math.round(num(bps, 0))));
  return `${(clamped / 100).toFixed(2)}%`;
}

/**
 * The Markets/Shipping "Checkout Calculation Preview" sentence:
 * `Shoppers in REGION pay X shipping (DAYS) and Y% tax. Free shipping unlocks
 * at Z. Local pickup enabled.` Money formatting is injected so each surface
 * formats in the store's currency.
 */
export function buildCheckoutPreviewSentence(
  profile: ShippingProfileDTO,
  formatCents: (cents: number) => string,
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
 * `UpsertShippingProfileSchema` (camelCase). The threshold field is
 * `.nullable().optional()` with NO schema default, and the route stores
 * `body.freeShippingThresholdCents ?? null` — so an explicit null and an
 * absent key are equivalent on the wire (DB NULL). Web's
 * `sellerApi.upsertShipping(store.id, normalized)` sends the clamped DTO
 * as-is; this payload is the same body for the mobile screen.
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
