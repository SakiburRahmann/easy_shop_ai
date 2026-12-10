import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SHIPPING_PROFILE,
  mapShippingProfileRow,
  clampShippingProfile,
  formatTaxBpsPercent,
  buildCheckoutPreviewSentence,
  toUpsertPayload,
  type ShippingProfileDTO,
} from './seller-shipping.js';

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

test('mapShippingProfileRow maps a raw snake_case API row (web mapShippingRow parity)', () => {
  const row = mapShippingProfileRow({
    id: 'sp_1',
    store_id: 'st_9',
    name: 'North America',
    region: 'US-CA',
    flat_rate_cents: 750,
    free_shipping_threshold_cents: 7500,
    local_pickup_enabled: true,
    estimated_days: '2-4 business days',
    tax_rate_bps: 825,
    is_default: true,
  });
  assert.deepEqual(row, {
    id: 'sp_1',
    storeId: 'st_9',
    name: 'North America',
    region: 'US-CA',
    flatRateCents: 750,
    freeShippingThresholdCents: 7500,
    localPickupEnabled: true,
    estimatedDays: '2-4 business days',
    taxRateBps: 825,
  });
});

test('mapShippingProfileRow falls back to web defaults for empty rows', () => {
  assert.deepEqual(mapShippingProfileRow(undefined), DEFAULT_SHIPPING_PROFILE);
  assert.deepEqual(mapShippingProfileRow([]), DEFAULT_SHIPPING_PROFILE);
  assert.deepEqual(mapShippingProfileRow(null), DEFAULT_SHIPPING_PROFILE);
  // takes the FIRST row when the API array arrives
  const first = mapShippingProfileRow([
    { name: 'First', region: 'EU', flat_rate_cents: 500 },
    { name: 'Second', region: 'APAC', flat_rate_cents: 900 },
  ]);
  assert.equal(first.name, 'First');
  assert.equal(first.flatRateCents, 500);
});

test('mapShippingProfileRow keeps null threshold null and tolerates camelCase', () => {
  const row = mapShippingProfileRow({
    storeId: 'st_1',
    name: 'Global',
    flatRateCents: 300,
    freeShippingThresholdCents: null,
    localPickupEnabled: true,
    estimatedDays: '5-8 business days',
    taxRateBps: 0,
  });
  assert.equal(row.freeShippingThresholdCents, null);
  assert.equal(row.storeId, 'st_1');
  assert.equal(row.localPickupEnabled, true);
  // missing threshold key entirely -> null (never NaN/0)
  const bare = mapShippingProfileRow({ name: 'Bare' });
  assert.equal(bare.freeShippingThresholdCents, null);
  assert.equal(bare.taxRateBps, 0);
});

test('clampShippingProfile mirrors web: blank strings -> defaults, negatives clamped', () => {
  const clamped = clampShippingProfile({
    name: '   ',
    region: '',
    flatRateCents: -500,
    freeShippingThresholdCents: -1,
    localPickupEnabled: false,
    estimatedDays: '  ',
    taxRateBps: -100,
  });
  assert.equal(clamped.name, 'Standard Shipping');
  assert.equal(clamped.region, 'Domestic');
  assert.equal(clamped.estimatedDays, '3–5 business days', 'web clamp default (en dash)');
  assert.equal(clamped.flatRateCents, 0);
  assert.equal(clamped.freeShippingThresholdCents, 0);
  assert.equal(clamped.taxRateBps, 0);
});

test('clampShippingProfile rounds and caps tax at the schema max (5000 bps)', () => {
  const clamped = clampShippingProfile({
    ...DEFAULT_SHIPPING_PROFILE,
    flatRateCents: 749.6,
    freeShippingThresholdCents: 7500.4,
    taxRateBps: 9000,
  });
  assert.equal(clamped.flatRateCents, 750);
  assert.equal(clamped.freeShippingThresholdCents, 7500);
  assert.equal(clamped.taxRateBps, 5000);
});

test('formatTaxBpsPercent mirrors web exactly', () => {
  assert.equal(formatTaxBpsPercent(0), '0.00%');
  assert.equal(formatTaxBpsPercent(750), '7.50%');
  assert.equal(formatTaxBpsPercent(825), '8.25%');
  assert.equal(formatTaxBpsPercent(5000), '50.00%');
  assert.equal(formatTaxBpsPercent(9000), '50.00%', 'caps at schema max');
  assert.equal(formatTaxBpsPercent(-5), '0.00%');
  assert.equal(formatTaxBpsPercent(Number.NaN), '0.00%');
});

test('buildCheckoutPreviewSentence mirrors the web preview copy', () => {
  const full = buildCheckoutPreviewSentence(
    {
      ...DEFAULT_SHIPPING_PROFILE,
      region: 'US-CA',
      flatRateCents: 750,
      estimatedDays: '2-4 business days',
      taxRateBps: 825,
      freeShippingThresholdCents: 7500,
      localPickupEnabled: true,
    },
    usd
  );
  assert.equal(
    full,
    'Shoppers in US-CA pay $7.50 shipping (2-4 business days) and 8.25% tax. Free shipping unlocks at $75.00. Local pickup enabled.'
  );

  const minimal = buildCheckoutPreviewSentence(DEFAULT_SHIPPING_PROFILE, usd);
  assert.equal(minimal, 'Shoppers in GLOBAL pay $0.00 shipping (3-5 business days) and 0.00% tax.');

  const withThresholdOnly = buildCheckoutPreviewSentence(
    { ...DEFAULT_SHIPPING_PROFILE, freeShippingThresholdCents: 5000 },
    usd
  );
  assert.equal(
    withThresholdOnly,
    'Shoppers in GLOBAL pay $0.00 shipping (3-5 business days) and 0.00% tax. Free shipping unlocks at $50.00.'
  );

  const withPickupOnly = buildCheckoutPreviewSentence(
    { ...DEFAULT_SHIPPING_PROFILE, localPickupEnabled: true },
    usd
  );
  assert.ok(withPickupOnly.endsWith('Local pickup enabled.'));
});

test('toUpsertPayload produces the exact camelCase body UpsertShippingProfileSchema parses', () => {
  const payload = toUpsertPayload({
    ...DEFAULT_SHIPPING_PROFILE,
    id: 'sp_1',
    storeId: 'st_9',
    region: 'EU',
    flatRateCents: 500,
    freeShippingThresholdCents: 6000,
    localPickupEnabled: true,
    estimatedDays: '3-5 business days',
    taxRateBps: 2000,
  });
  assert.deepEqual(payload, {
    name: 'Standard Shipping',
    region: 'EU',
    flatRateCents: 500,
    freeShippingThresholdCents: 6000,
    localPickupEnabled: true,
    estimatedDays: '3-5 business days',
    taxRateBps: 2000,
  });
  // server-owned fields never leak into the PUT body
  assert.ok(!('id' in payload));
  assert.ok(!('storeId' in payload));
  assert.ok(!('is_default' in payload));
});

test('profile fields the dashboard renders exist on the type (compile-time guard)', () => {
  const profile: ShippingProfileDTO = { ...DEFAULT_SHIPPING_PROFILE, name: 'X' };
  assert.equal(typeof profile.flatRateCents, 'number');
  assert.equal(typeof profile.localPickupEnabled, 'boolean');
});
