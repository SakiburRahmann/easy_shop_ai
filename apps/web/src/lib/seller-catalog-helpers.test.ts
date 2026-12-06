import test from 'node:test';
import assert from 'node:assert/strict';
import {
  centsToDollarInput,
  parseServiceSlotsDraft,
  parseVariantsDraft,
  parseWholesaleTiersDraft,
  upcomingDateIso,
} from './seller-catalog-helpers';

test('upcomingDateIso produces a YYYY-MM-DD date string', () => {
  assert.match(upcomingDateIso(3), /^\d{4}-\d{2}-\d{2}$/);
});

test('centsToDollarInput formats numbers cleanly and ignores nullish', () => {
  assert.equal(centsToDollarInput(4900), '49.00');
  assert.equal(centsToDollarInput(null), '');
  assert.equal(centsToDollarInput(undefined), '');
});

test('parseWholesaleTiersDraft deduplicates, sorts ascending, and validates minQty >= 2', () => {
  const bad = parseWholesaleTiersDraft([{ minQty: '1', unitPriceDollars: '10.00' }]);
  assert.ok(bad.error);

  const ok = parseWholesaleTiersDraft([
    { minQty: '25', unitPriceDollars: '18.50' },
    { minQty: '10', unitPriceDollars: '21.00' },
    { minQty: '10', unitPriceDollars: '20.00' },
    { minQty: '', unitPriceDollars: '' },
  ]);
  assert.equal(ok.error, undefined);
  assert.deepEqual(ok.tiers, [
    { minQty: 10, unitPriceCents: 2000 },
    { minQty: 25, unitPriceCents: 1850 },
  ]);
});

test('parseVariantsDraft validates titles and guarantees exactly one default variant', () => {
  const missingTitle = parseVariantsDraft(
    [{ title: '', sku: 'SKU-1', priceDollars: '12.00', stockQty: '5', isDefault: false }],
    1500
  );
  assert.ok(missingTitle.error);

  const valid = parseVariantsDraft(
    [
      { title: 'Small', sku: 'S-1', priceDollars: '', stockQty: '8', isDefault: false },
      { title: 'Large', sku: 'L-1', priceDollars: '24.00', stockQty: '4', isDefault: false },
    ],
    1900
  );
  assert.equal(valid.error, undefined);
  assert.equal(valid.variants.length, 2);
  assert.equal(valid.variants[0]?.priceCents, 1900);
  assert.equal(valid.variants[0]?.isDefault, true);
  assert.equal(valid.variants[1]?.isDefault, false);
});

test('parseServiceSlotsDraft enforces YYYY-MM-DD date and start < end', () => {
  const dateStr = upcomingDateIso(5);
  const badTime = parseServiceSlotsDraft([
    { date: dateStr, startTime: '14:00', endTime: '13:00', available: true },
  ]);
  assert.ok(badTime.error);

  const good = parseServiceSlotsDraft([
    { date: dateStr, startTime: '10:00', endTime: '11:30', available: true },
  ]);
  assert.equal(good.error, undefined);
  assert.deepEqual(good.slots, [
    { date: dateStr, startTime: '10:00', endTime: '11:30', available: true },
  ]);
});
