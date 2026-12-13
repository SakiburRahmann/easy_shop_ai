import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProductDTO } from '@easyshop/shared';
import { collectWishlistResults, planWishlistFetch } from './wishlist-hydration';
import type { WishlistEntry } from './normalize';

function makeProduct(id: string, overrides: Partial<ProductDTO> = {}): ProductDTO {
  return {
    id,
    storeId: 's-1',
    slug: `item-${id}`,
    title: `Product ${id}`,
    subtitle: '',
    description: '',
    brand: 'Nordic Hearth',
    categoryId: 'home-living',
    subcategoryId: 'lighting',
    fulfillmentType: 'physical',
    priceCents: 4500,
    compareAtPriceCents: null,
    trackInventory: true,
    stockQty: 8,
    images: [],
    tags: [],
    isFeatured: false,
    status: 'active',
    ratingAvg: 4.8,
    ratingCount: 12,
    salesCount: 40,
    specs: {},
    wholesaleTiers: [],
    serviceSlots: [],
    createdAt: '2026-12-06T00:00:00Z',
    ...overrides,
  };
}

function entry(productId: string, product: ProductDTO | null = null): WishlistEntry {
  return { productId, createdAt: null, product };
}

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

test('planWishlistFetch picks only id-only rows and excludes known, in-flight and failed ids', () => {
  const entries = [
    entry('a', makeProduct('a')), // carries an embedded product: never planned
    entry('b'), // needs a fetch
    entry('c'), // excluded: already hydrated
    entry('d'), // excluded: in flight
    entry('e'), // excluded: confirmed absent this session
  ];
  const plan = planWishlistFetch(entries, {
    hydrated: { c: makeProduct('c') },
    hydrating: new Set(['d']),
    failedIds: new Set(['e']),
  });
  assert.deepEqual(plan, ['b']);
});

test('planWishlistFetch caps a large wishlist at 24 ids per run', () => {
  const entries = Array.from({ length: 30 }, (_, i) => entry(`id-${i}`));
  const plan = planWishlistFetch(entries, { hydrated: {}, hydrating: new Set(), failedIds: new Set() });
  assert.equal(plan.length, 24);
});

test('collectWishlistResults splits resolved products from confirmed-absent ids', () => {
  const a = makeProduct('a');
  const b = makeProduct('b');
  // Chunk shapes on the wire: a compare batch answers with the pairs it
  // found (absent ids are simply missing from the response), a lone-row
  // fetch answers with one pair, a failed chunk answers with null.
  const outcome = collectWishlistResults(['a', 'b', 'c'], [[['a', a]], null, [['b', b]]]);
  assert.deepEqual(outcome.found, [
    ['a', a],
    ['b', b],
  ]);
  assert.deepEqual([...outcome.foundIds].sort(), ['a', 'b']);
  assert.deepEqual(outcome.failedIds, ['c']);
});

// The P1 from the maintainer review on PR #361: `setHydrating` runs synchronously
// in the effect body and `hydrating` is in the deps, so React tears the
// effect down before the network resolves. A `cancelled` flag therefore
// discarded every result and left id-only rows skeleton-stuck forever.
// This test renders the effect's exact lifecycle (plan → in-flight re-render
// → teardown → late resolve) through a real async cycle, the gate blind
// spot the review called out.
test('REGRESSION PR #361: batch results apply after the effect teardown triggered by setHydrating', async () => {
  const entries = [entry('a'), entry('b'), entry('c'), entry('d')];
  let hydrated: Record<string, ProductDTO> = {};
  const hydrating = new Set<string>();
  const failedIds = new Set<string>();

  // Effect run 1: first render with id-only rows.
  const missing1 = planWishlistFetch(entries, { hydrated, hydrating, failedIds });
  assert.deepEqual(missing1, ['a', 'b', 'c', 'd']);
  // setHydrating runs synchronously in the effect body; the state change
  // re-renders the component.
  for (const id of missing1) hydrating.add(id);

  // React re-runs the effect because `hydrating` changed: run 1's cleanup
  // executes (the old `cancelled` flag flipped true exactly here) and run 2
  // plans from the new state.
  await tick();
  const missing2 = planWishlistFetch(entries, { hydrated, hydrating, failedIds });
  assert.deepEqual(missing2, [], 'run 2 must not double-fetch ids run 1 already holds');

  // Run 1's network resolves AFTER the teardown. Under the cancelled guard
  // this branch was a no-op; the fix must apply the results.
  const products = missing1.map((id) => [id, makeProduct(id)] as const);
  const outcome = collectWishlistResults(missing1, [products]);
  assert.deepEqual(outcome.failedIds, []);
  // Functional-updater merge into latest state, as the page does.
  const nextHydrated = { ...hydrated };
  for (const [id, product] of outcome.found) nextHydrated[id] = product;
  hydrated = nextHydrated;
  for (const id of missing1) hydrating.delete(id);

  assert.deepEqual(
    Object.keys(hydrated).sort(),
    ['a', 'b', 'c', 'd'],
    'every id-only row hydrated despite the mid-flight teardown',
  );
  const missing3 = planWishlistFetch(entries, { hydrated, hydrating, failedIds });
  assert.deepEqual(missing3, [], 'no re-fetch after hydration (converged)');
});

test('absent ids converge: recorded as failed, never re-planned this session', () => {
  const entries = [entry('gone')];
  const failedIds = new Set<string>();
  const missing1 = planWishlistFetch(entries, { hydrated: {}, hydrating: new Set(), failedIds });
  assert.deepEqual(missing1, ['gone']);
  // The batch resolves without the id (compare silently drops inactive
  // products): it must be marked failed, and the next plan must skip it.
  const outcome = collectWishlistResults(missing1, [[]]);
  for (const id of outcome.failedIds) failedIds.add(id);
  assert.deepEqual([...failedIds], ['gone']);
  const missing2 = planWishlistFetch(entries, { hydrated: {}, hydrating: new Set(), failedIds });
  assert.deepEqual(missing2, [], 'absent id is not refetched (no infinite loop)');
});

test('removing a row forgets its failure so re-adding it retries (mid-flight-removal re-arm)', () => {
  // Session state: "x" failed earlier.
  const failedIds = new Set<string>(['x']);
  let entries = [entry('x')];
  let plan = planWishlistFetch(entries, { hydrated: {}, hydrating: new Set(), failedIds });
  assert.deepEqual(plan, [], 'failed id stays absent while the row exists');

  // The shopper removes the row: the page forgets ids that are no longer
  // present (the ref housekeeping in the effect).
  entries = [];
  for (const id of [...failedIds]) {
    if (!entries.some((candidate) => candidate.productId === id)) failedIds.delete(id);
  }

  // The row comes back (re-added from a product page).
  entries = [entry('x')];
  plan = planWishlistFetch(entries, { hydrated: {}, hydrating: new Set(), failedIds });
  assert.deepEqual(plan, ['x'], 'a re-added row retries after a previous failure');
});

test('overlapping batches with disjoint id sets merge without loss (late batch lands last)', async () => {
  // 30 id-only rows: the 24-per-run cap makes run 1 hold id-0..id-23 and run
  // 2 (after the setHydrating re-render) take the remaining six — disjoint.
  const entries = Array.from({ length: 30 }, (_, i) => entry(`id-${i}`));
  let hydrated: Record<string, ProductDTO> = {};
  const hydrating = new Set<string>();
  const failedIds = new Set<string>();

  const missing1 = planWishlistFetch(entries, { hydrated, hydrating, failedIds });
  assert.equal(missing1.length, 24);
  for (const id of missing1) hydrating.add(id);
  await tick();
  const missing2 = planWishlistFetch(entries, { hydrated, hydrating, failedIds });
  assert.deepEqual(
    missing2,
    ['id-24', 'id-25', 'id-26', 'id-27', 'id-28', 'id-29'],
    'run 2 takes only the ids run 1 does not hold',
  );
  for (const id of missing2) hydrating.add(id);

  // Out-of-order resolution: run 2 lands first, run 1 later. Each merge is
  // a functional update onto the latest state, so nothing is clobbered.
  const applyBatch = (outcome: ReturnType<typeof collectWishlistResults>) => {
    const nextHydrated = { ...hydrated };
    for (const [id, product] of outcome.found) nextHydrated[id] = product;
    hydrated = nextHydrated;
  };
  const batch2 = collectWishlistResults(missing2, [missing2.map((id) => [id, makeProduct(id)] as const)]);
  applyBatch(batch2);
  const batch1 = collectWishlistResults(missing1, [missing1.map((id) => [id, makeProduct(id)] as const)]);
  applyBatch(batch1);

  assert.equal(Object.keys(hydrated).length, 30, 'both batches survive out-of-order arrival');
  for (const id of missing1) hydrating.delete(id);
  for (const id of missing2) hydrating.delete(id);
  const finalPlan = planWishlistFetch(entries, { hydrated, hydrating, failedIds });
  assert.deepEqual(finalPlan, [], 'converged: nothing left to fetch');
});
