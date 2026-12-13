# RFC 006: PDP shipping estimate (honest "Ships in …" line on the product page)

**Author:** maintainer (Frontend, Commerce Flow)
**Status:** PROPOSED — awaiting owner ratification; implemented additively in the same change per project 7.4 ("consumers adapt in the same change").
**Priority rationale:** Baymard Institute's checkout research consistently ranks missing shipping information among the top causes of cart abandonment at the PDP→cart step; Amazon, Etsy and Temu all surface a delivery/shipping expectation on the product page itself. Our PDP showed stock and price but nothing about shipping.

## Problem

The product detail page gives shoppers no shipping expectation. A shopper must add to cart (or open the cart) to learn the store ships in "3-5 business days" or that free shipping starts at a threshold. Competing storefronts put this in the buy box, where the purchase decision happens. The data already exists in our system: `shipping_profiles.estimated_days`, `free_shipping_threshold_cents`, and `flat_rate_cents` — the cart endpoint already reads it (see `apps/api/src/routes/cart.ts`), but the PDP payload drops it on the floor.

## Proposal (additive only)

1. **Shared type** (`packages/shared/src/types.ts`): new optional `PdpShippingEstimateDTO { estimatedDays: string; freeShippingThresholdCents: number | null; flatRateCents: number | null }`, exposed as optional `shippingEstimate` on `PdpPayloadDTO`. Optional field → older clients and older APIs stay wire-compatible; nothing breaks.
2. **API** (`apps/api/src/routes/marketplace.ts`, `GET /products/:idOrSlug`): one extra parallel query — the store's **default** shipping profile (`shipping_profiles.store_id = <store> AND is_default = true`), same table the cart uses. Mapped defensively (missing table or row degrades to `null`, matching the route's existing vote-tally degradation pattern). No existing field changes; response remains backward compatible.
3. **Web PDP** (`apps/web/src/components/product-detail.tsx`): for **physical** products only, a quiet line under the stock indicator: truck icon + "Ships in {estimatedDays}", plus "Free shipping over {threshold}" (emerald) or, when no threshold exists, "Shipping from {flat rate}". Digital products and services render nothing (digital unlocks instantly; services are booked, not shipped).
4. **Guardrails** (`apps/web/src/lib/pdp-helpers.ts` → `buildPdpShippingEstimateLines`): profile-authored text is trimmed and capped at 60 chars; non-finite cents values are dropped; negative threshold collapses to "Free shipping"; when a real threshold exists the flat-rate line is suppressed (the threshold already implies the cheaper outcome).

## Alternatives considered

- **Date-range estimate ("Get it by Dec 15–19")** — rejected for now: honest date math needs carrier/origin data we do not collect; promising a date we cannot honour would be a lying UI pattern (project §1 quality bar). The store-authored lead-time text is what the seller actually stands behind. Revisit if carriers are ever integrated.
- **Render estimate from cart context on PDP** — rejected: PDP is browseable without a cart; the estimate must not depend on cart state.
- **Ship `estimatedDays` inside `StoreDTO`** — rejected: StoreDTO is mapped in many lanes; a PDP-scoped optional field is the smallest honest surface (no other consumer is forced to care).

## Impact

- **web:** +1 line in the buy box; no route or layout change; new pure helper + unit tests.
- **api:** +1 parallel `maybeSingle()` query on the PDP route (no N+1, no new endpoint); payload gains one optional field.
- **mobile:** none (mobile does not consume PdpPayloadDTO today; the field is optional so future consumers can ignore it).
- **bundle budget:** no new dependency, no route change; `/product` bytes move only by the size of the helper (~a few hundred bytes, well inside the 975,000 B restored budget).

## Migration plan

None required. The field is optional and additive; old API responses render exactly as before.

## Rollback plan

Revert the single commit: the UI block is behind `payload.shippingEstimate`, so even a stale web build against a reverted API renders nothing extra. No schema or data changes.

## Verification

- `apps/web/src/lib/pdp-helpers.test.ts`: 4 new tests (line set with threshold; flat-rate fallback; garbage-profile degradation; lead-time cap).
- Full battery before push: shared+api+web typecheck, lint, unit tests, web build + bundle-budget gate.
