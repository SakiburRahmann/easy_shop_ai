import test from 'node:test';
import assert from 'node:assert/strict';
import { STORE_SETTINGS_LIMITS } from './seller-studio-helpers';
import { friendlyStoreCreateError, wizardCurrencyOptions } from './store-wizard-helpers';

test('wizardCurrencyOptions is data-driven from the canonical currency list and includes BDT (S3-F)', () => {
  const opts = wizardCurrencyOptions();
  assert.deepEqual(opts.map((o) => o.code), [...STORE_SETTINGS_LIMITS.currencies]);
  assert.equal(opts.some((o) => o.code === 'BDT'), true, 'founder market BDT must be selectable in the wizard');
  assert.equal(opts.some((o) => o.code === 'USD'), true);
  assert.equal(opts.find((o) => o.code === 'BDT')!.label, 'BDT (৳)');
  assert.equal(opts.find((o) => o.code === 'USD')!.label, 'USD ($)');
  assert.equal(opts.find((o) => o.code === 'EUR')!.label, 'EUR (€)');
  // Every canonical code must have a display label (symbol map covers the list).
  for (const code of STORE_SETTINGS_LIMITS.currencies) {
    assert.ok(opts.find((o) => o.code === code)!.label.length >= 3);
  }
});

test('friendlyStoreCreateError turns SLUG_TAKEN into recovery guidance and passes other messages through (S2-B)', () => {
  const slugTaken = 'Store slug "atelier-kuro" is already taken';
  const guided = friendlyStoreCreateError(slugTaken, 'atelier-kuro');
  assert.ok(guided.includes('atelier-kuro'), 'guidance echoes the slug');
  assert.ok(guided.includes('different slug'), 'offers the retry-with-new-slug path');
  assert.ok(guided.includes('seller dashboard'), 'offers the recover-existing-store path');
  // Non-slug API errors surface unchanged (honest passthrough, no overwriting).
  assert.equal(
    friendlyStoreCreateError('Network request failed', 'some-slug'),
    'Network request failed',
  );
  // Empty message falls back to the wizard's generic line.
  assert.equal(friendlyStoreCreateError('', 'some-slug'), 'Could not create store');
});
