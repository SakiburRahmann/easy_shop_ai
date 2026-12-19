/**
 * ARCH-05 contract tests — canonical seller domain contracts.
 *
 * Pins the facts that previously lived in hand-maintained mirrors (web
 * seller-studio-helpers.ts + studio-api.ts vs mobile seller-shipping.ts /
 * seller-content.ts / seller-lead-flow.ts / search-helpers.ts, api
 * seller.ts PATCH-lead z.enum) so the shared modules cannot drift from the
 * behavior the surfaces shipped:
 *  - shipping: clamp bounds + fallbacks, mapper shapes (snake/camel/array/
 *    nothing, guarded non-finite), wire roundtrip against
 *    UpsertShippingProfileSchema, preview sentence, tax label
 *  - lead pipeline: walk order, archived wrap-around, unknown/legacy entry,
 *    case-sensitivity, vocabulary pinned to the API enum
 *  - content kinds: exhaustive equivalence with the shipped 4-kind set and
 *    CreateStoreContentSchema accepting exactly that set
 *  - search: the semantic-fallback gate matrix (empty query never trips)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { UpsertShippingProfileSchema, CreateStoreContentSchema } from './schemas.js';
import {
  DEFAULT_SHIPPING_PROFILE,
  buildCheckoutPreviewSentence,
  clampShippingProfile,
  formatTaxBpsPercent,
  mapShippingProfileRow,
  toUpsertPayload,
  type ShippingProfileDTO,
} from './shipping.js';
import { SELLER_LEAD_STATUSES, nextLeadStatus, type SellerLeadStatus } from './lead-flow.js';
import { STORE_CONTENT_KINDS, type StoreContentKind } from './store-content.js';
import { isSemanticFallbackResults } from './search.js';

// ---------------------------------------------------------------------------
// shipping
// ---------------------------------------------------------------------------

function profile(overrides: Partial<ShippingProfileDTO>): ShippingProfileDTO {
  return { ...DEFAULT_SHIPPING_PROFILE, ...overrides };
}

test('clampShippingProfile mirrors the shipped web/mobile clamp exactly', () => {
  // BLANK strings fall back to the schema/product defaults; meaningful input
  // is trimmed, never rewritten (the shipped clamp behavior).
  assert.deepEqual(
    clampShippingProfile(
      profile({ name: '', region: '', estimatedDays: '  ', flatRateCents: -500, taxRateBps: -10 }),
    ),
    {
      ...DEFAULT_SHIPPING_PROFILE,
      name: 'Standard Shipping',
      region: 'Domestic',
      estimatedDays: '3–5 business days',
      flatRateCents: 0,
      freeShippingThresholdCents: null,
      localPickupEnabled: false,
      taxRateBps: 0,
    },
  );
  assert.equal(
    clampShippingProfile(profile({ taxRateBps: 9000 })).taxRateBps,
    5000,
    'tax bps capped at the schema max 5000',
  );
  assert.equal(
    clampShippingProfile(profile({ taxRateBps: 1234.6 })).taxRateBps,
    1235,
    'tax bps rounded to int',
  );
  assert.equal(
    clampShippingProfile(profile({ flatRateCents: 999.4 })).flatRateCents,
    999,
    'flat rate rounded to int',
  );
  assert.equal(
    clampShippingProfile(profile({ freeShippingThresholdCents: -1 })).freeShippingThresholdCents,
    0,
    'negative threshold clamps to 0, not null',
  );
  assert.equal(
    clampShippingProfile(profile({ freeShippingThresholdCents: null })).freeShippingThresholdCents,
    null,
    'null threshold passes through (API stores null when absent)',
  );
  assert.equal(
    clampShippingProfile(profile({ name: '  ' })).name,
    'Standard Shipping',
    'blank name falls back to the schema default',
  );
  assert.equal(
    clampShippingProfile(profile({ estimatedDays: '  ' })).estimatedDays,
    '3–5 business days',
    'en-dash fallback preserved verbatim from the shipped mirrors',
  );
  assert.equal(
    clampShippingProfile(profile({ name: ' Express ' })).name,
    'Express',
    'meaningful input is trimmed, not rewritten',
  );
});

test('formatTaxBpsPercent mirrors the shipped formatter', () => {
  assert.equal(formatTaxBpsPercent(0), '0.00%');
  assert.equal(formatTaxBpsPercent(5000), '50.00%');
  assert.equal(formatTaxBpsPercent(750), '7.50%');
  assert.equal(formatTaxBpsPercent(-5), '0.00%');
  assert.equal(formatTaxBpsPercent(9000), '50.00%');
  assert.equal(formatTaxBpsPercent(Number.NaN), '0.00%');
  assert.equal(formatTaxBpsPercent(1234.6), '12.35%');
});

test('mapShippingProfileRow handles every wire shape the surfaces receive', () => {
  const snakeRow = {
    id: 'row-1',
    store_id: 'store-9',
    name: 'Express',
    region: 'EU',
    flat_rate_cents: 1500,
    free_shipping_threshold_cents: 50000,
    local_pickup_enabled: true,
    estimated_days: '1-2 business days',
    tax_rate_bps: 250,
  };
  assert.deepEqual(mapShippingProfileRow([snakeRow]), {
    id: 'row-1',
    storeId: 'store-9',
    name: 'Express',
    region: 'EU',
    flatRateCents: 1500,
    freeShippingThresholdCents: 50000,
    localPickupEnabled: true,
    estimatedDays: '1-2 business days',
    taxRateBps: 250,
  });
  assert.deepEqual(
    mapShippingProfileRow(snakeRow),
    mapShippingProfileRow([snakeRow]),
    'single row and list form agree',
  );
  assert.deepEqual(mapShippingProfileRow(undefined), DEFAULT_SHIPPING_PROFILE);
  assert.deepEqual(mapShippingProfileRow([]), DEFAULT_SHIPPING_PROFILE);
  assert.deepEqual(mapShippingProfileRow('garbage'), DEFAULT_SHIPPING_PROFILE);
  assert.deepEqual(
    mapShippingProfileRow({ flatRateCents: 700 }),
    { ...DEFAULT_SHIPPING_PROFILE, id: undefined, storeId: undefined, flatRateCents: 700 },
    'camelCase round-trip form accepted',
  );
  assert.equal(
    mapShippingProfileRow({ flat_rate_cents: 'oops' }).flatRateCents,
    0,
    'non-finite numbers fall back instead of poisoning the DTO with NaN',
  );
  assert.equal(
    mapShippingProfileRow({ name: '' }).name,
    'Standard Shipping',
    'empty strings fall back to defaults',
  );
  assert.equal(mapShippingProfileRow({}).freeShippingThresholdCents, null);
});

test('toUpsertPayload output parses against UpsertShippingProfileSchema (the wire pin)', () => {
  const wild: ShippingProfileDTO = {
    id: 'x',
    storeId: 'y',
    name: '  Express  ',
    region: '  EU  ',
    flatRateCents: -50,
    freeShippingThresholdCents: 100.9,
    localPickupEnabled: true,
    estimatedDays: 'tomorrow',
    taxRateBps: 750,
  };
  const parsed = UpsertShippingProfileSchema.safeParse(toUpsertPayload(wild));
  assert.ok(parsed.success, JSON.stringify(parsed.error?.issues));
  assert.deepEqual(parsed.data, {
    name: 'Express',
    region: 'EU',
    flatRateCents: 0,
    freeShippingThresholdCents: 101,
    localPickupEnabled: true,
    estimatedDays: 'tomorrow',
    taxRateBps: 750,
  });
  const nullThreshold = UpsertShippingProfileSchema.safeParse(
    toUpsertPayload(profile({ freeShippingThresholdCents: null })),
  );
  assert.ok(nullThreshold.success);
  assert.equal(
    nullThreshold.data?.freeShippingThresholdCents,
    null,
    'threshold is .nullable().optional() with no schema default; the API stores ?? null (DB NULL)',
  );
});

test('buildCheckoutPreviewSentence mirrors the shipped preview copy', () => {
  const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
  assert.equal(
    buildCheckoutPreviewSentence(profile({ region: 'EU', flatRateCents: 1500, taxRateBps: 250 }), usd),
    'Shoppers in EU pay $15.00 shipping (3-5 business days) and 2.50% tax.',
  );
  assert.equal(
    buildCheckoutPreviewSentence(
      profile({ freeShippingThresholdCents: 50000, localPickupEnabled: true }),
      usd,
    ),
    'Shoppers in GLOBAL pay $0.00 shipping (3-5 business days) and 0.00% tax. ' +
      'Free shipping unlocks at $500.00. Local pickup enabled.',
  );
});

// ---------------------------------------------------------------------------
// lead pipeline
// ---------------------------------------------------------------------------

test('nextLeadStatus walks the pipeline in order', () => {
  assert.equal(nextLeadStatus('new'), 'contacted');
  assert.equal(nextLeadStatus('contacted'), 'converted');
  assert.equal(nextLeadStatus('converted'), 'archived');
  assert.equal(nextLeadStatus('archived'), 'new', 'archived wraps around (re-open)');
});

test('nextLeadStatus treats unknown or missing status as fresh pipeline entry', () => {
  assert.equal(nextLeadStatus(null), 'new');
  assert.equal(nextLeadStatus(undefined), 'new');
  assert.equal(nextLeadStatus(''), 'new');
  assert.equal(nextLeadStatus('weird-legacy-value'), 'new');
  assert.equal(nextLeadStatus('NEW'), 'new', 'case-sensitive like the API enum');
});

test('SELLER_LEAD_STATUSES is pinned to the API PATCH-lead enum order', () => {
  assert.deepEqual([...SELLER_LEAD_STATUSES], ['new', 'contacted', 'converted', 'archived']);
  const statuses: SellerLeadStatus[] = [...SELLER_LEAD_STATUSES];
  assert.equal(statuses.length, 4);
});

// ---------------------------------------------------------------------------
// content kinds
// ---------------------------------------------------------------------------

test('STORE_CONTENT_KINDS is the exact shipped 4-kind set', () => {
  assert.deepEqual([...STORE_CONTENT_KINDS], ['media', 'announcement', 'policy', 'page']);
});

test('CreateStoreContentSchema accepts exactly the shared kind set', () => {
  const base = { title: 'T', body: 'B' };
  for (const kind of STORE_CONTENT_KINDS as readonly StoreContentKind[]) {
    const parsed = CreateStoreContentSchema.safeParse({ ...base, kind });
    assert.ok(parsed.success, `kind ${kind} must validate`);
  }
  const rejected = CreateStoreContentSchema.safeParse({ ...base, kind: 'banner' });
  assert.ok(!rejected.success, 'unknown kinds must still be rejected by the schema');
});

// ---------------------------------------------------------------------------
// search semantic-fallback gate
// ---------------------------------------------------------------------------

test('isSemanticFallbackResults gate matrix (parity with both shipped copies)', () => {
  assert.equal(isSemanticFallbackResults('shoes', { semantic: true }), true);
  assert.equal(isSemanticFallbackResults('shoes', { semantic: false }), false);
  assert.equal(isSemanticFallbackResults('shoes', { }), false);
  assert.equal(isSemanticFallbackResults('shoes', null), false);
  assert.equal(isSemanticFallbackResults('shoes', undefined), false);
  assert.equal(isSemanticFallbackResults('', { semantic: true }), false, 'empty query never trips');
  assert.equal(
    isSemanticFallbackResults('   ', { semantic: true }),
    false,
    'whitespace query never trips',
  );
  assert.equal(isSemanticFallbackResults(null, { semantic: true }), false);
  assert.equal(isSemanticFallbackResults(undefined, { semantic: true }), false);
});
