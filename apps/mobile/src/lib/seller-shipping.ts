/**
 * Markets, Shipping & Tax — seller-shipping contract (mobile seam).
 *
 * ARCH-05: the canonical shipping contracts — `ShippingProfileDTO`,
 * `DEFAULT_SHIPPING_PROFILE`, `mapShippingProfileRow`, `clampShippingProfile`,
 * `formatTaxBpsPercent`, `buildCheckoutPreviewSentence`, `toUpsertPayload` —
 * live in `@easyshop/shared` (packages/shared/src/shipping.ts) as the ONE
 * home for web + mobile + the UpsertShippingProfileSchema wire contract.
 * This module is a re-export shim so the mobile screens (and the parity
 * tests below, which now pin the SHARED implementation) keep their import
 * surface. The hand-mirrored implementations that used to live here are
 * deleted, not duplicated.
 */

export {
  DEFAULT_SHIPPING_PROFILE,
  buildCheckoutPreviewSentence,
  clampShippingProfile,
  formatTaxBpsPercent,
  mapShippingProfileRow,
  toUpsertPayload,
} from '@easyshop/shared';
export type { ShippingProfileDTO } from '@easyshop/shared';
