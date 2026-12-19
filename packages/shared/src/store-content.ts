/**
 * G1-SHARED ARCH-05 — canonical store-content kind enum.
 *
 * ONE home for the 4 content kinds that were hand-copied as: shared
 * CreateStoreContentSchema z.enum literal, web studio-api.ts inline union +
 * SellerGrowthAndAiModules useState union, and mobile seller-content.ts
 * StoreContentKind/CONTENT_KINDS. The schema now consumes THIS tuple, so the
 * client-side type and the server validation can never drift.
 */

export const STORE_CONTENT_KINDS = ['media', 'announcement', 'policy', 'page'] as const;

export type StoreContentKind = (typeof STORE_CONTENT_KINDS)[number];
