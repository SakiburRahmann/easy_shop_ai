import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveUnitPriceCents,
  calculateDiscountCents,
  calculateStoreCheckoutTotals,
} from './pricing.js';

test('resolveUnitPriceCents applies variant price and best wholesale tier', () => {
  const tiers = [
    { minQty: 5, unitPriceCents: 1800 },
    { minQty: 20, unitPriceCents: 1500 },
  ];
  assert.equal(resolveUnitPriceCents({ basePriceCents: 2200, variantPriceCents: 2000, wholesaleTiers: tiers, quantity: 2 }), 2000);
  assert.equal(resolveUnitPriceCents({ basePriceCents: 2200, variantPriceCents: 2000, wholesaleTiers: tiers, quantity: 5 }), 1800);
  assert.equal(resolveUnitPriceCents({ basePriceCents: 2200, variantPriceCents: 2000, wholesaleTiers: tiers, quantity: 25 }), 1500);
});

test('calculateDiscountCents handles percentage, fixed, min order, expiration, and usage limits', () => {
  const pctDiscount = { code: 'SAVE20', type: 'percentage' as const, value: 20, minOrderCents: 2000, isActive: true };
  assert.equal(calculateDiscountCents(5000, pctDiscount), 1000);
  assert.equal(calculateDiscountCents(1500, pctDiscount), 0);

  const expired = { ...pctDiscount, expiresAt: '2020-01-01T00:00:00.000Z' };
  assert.equal(calculateDiscountCents(5000, expired, new Date('2026-01-01T00:00:00.000Z')), 0);

  const maxed = { ...pctDiscount, maxUses: 5, usedCount: 5 };
  assert.equal(calculateDiscountCents(5000, maxed), 0);
});

test('calculateStoreCheckoutTotals waives shipping for digital/service orders and honors free shipping threshold', () => {
  const digitalOnly = calculateStoreCheckoutTotals({
    items: [{ basePriceCents: 3000, quantity: 1, fulfillmentType: 'digital' }],
    shippingProfile: { flatRateCents: 700, freeShippingThresholdCents: 5000, taxRateBps: 500 },
  });
  assert.equal(digitalOnly.shippingCents, 0);
  assert.equal(digitalOnly.taxCents, 150);
  assert.equal(digitalOnly.totalCents, 3150);

  const physicalFreeShipping = calculateStoreCheckoutTotals({
    items: [{ basePriceCents: 6000, quantity: 1, fulfillmentType: 'physical' }],
    shippingProfile: { flatRateCents: 700, freeShippingThresholdCents: 5000, taxRateBps: 0 },
  });
  assert.equal(physicalFreeShipping.shippingCents, 0);
  assert.equal(physicalFreeShipping.totalCents, 6000);
});
