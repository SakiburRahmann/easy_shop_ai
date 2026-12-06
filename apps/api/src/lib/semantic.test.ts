import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProductEmbeddingText,
  buildStoreEmbeddingText,
  embedQuery,
  inMemoryPaginate,
  mergeSearchResults,
  parseEmbeddingResponse,
  vectorToText,
} from './semantic.js';

test('product/store embedding text keeps the meaningful fields and drops empties', () => {
  const product = buildProductEmbeddingText({
    title: 'Aurora Merino Wool Sweater',
    subtitle: null,
    brand: 'Nordwear',
    description: 'Mid-weight knit',
    category_id: 'fashion-apparel',
    subcategory_id: 'clothing-store',
    price_cents: 8900,
  });
  assert.match(product, /Aurora Merino Wool Sweater/);
  assert.match(product, /Nordwear/);
  assert.match(product, /category: fashion-apparel/);
  assert.match(product, /\$89\.00/);
  assert.ok(!product.includes('null'));

  const store = buildStoreEmbeddingText({
    name: 'Atelier Kuro',
    tagline: 'Quiet luxury',
    description: '',
    category_id: 'fashion-apparel',
  });
  assert.match(store, /Atelier Kuro — Quiet luxury/);
  assert.ok(!store.includes('subcategory'));
});

test('parseEmbeddingResponse validates shape and degrades to null on garbage', () => {
  const good = parseEmbeddingResponse({ data: [Array.from({ length: 1024 }, () => 0.5)] });
  assert.equal(good?.length, 1024);
  assert.equal(parseEmbeddingResponse({ data: [[0.1, 0.2]] }), null);
  assert.equal(parseEmbeddingResponse({ data: 'nope' }), null);
  assert.equal(parseEmbeddingResponse(null), null);
  assert.equal(
    parseEmbeddingResponse({ data: [Array.from({ length: 1024 }, (_, i) => (i === 5 ? Number.NaN : 0.5))] }),
    null
  );
});

test('embedQuery prefers the AI binding and falls back to REST, degrading to null', async () => {
  const vector = Array.from({ length: 1024 }, () => 0.25);

  const viaBinding = await embedQuery('red t-shirt', {
    AI: { run: async (model, input) => {
      assert.equal(model, '@cf/baai/bge-m3');
      assert.deepEqual(input.text, ['red t-shirt']);
      return { data: [vector] };
    } },
  });
  assert.equal(viaBinding?.length, 1024);

  // Binding fails -> REST path runs (network/token dependent) but must never throw.
  const viaRest = await embedQuery('red t-shirt', {
    AI: { run: async () => { throw new Error('binding down'); } },
    CLOUDFLARE_ACCOUNT_ID: 'acct',
    CLOUDFLARE_API_TOKEN: 'tok',
  } as never);
  assert.ok(viaRest === null || viaRest.length === 1024);

  // Nothing configured -> null (search keeps full-text behavior).
  assert.equal(await embedQuery('red t-shirt', {}), null);
  assert.equal(await embedQuery('   ', {}), null);
});

test('vectorToText produces the pgvector literal format', () => {
  assert.equal(vectorToText([0.1, 0.2, 0.3]), '[0.1,0.2,0.3]');
});

test('mergeSearchResults dedupes and caps without reordering exact hits', () => {
  const primary = [{ id: 'a' }, { id: 'b' }];
  const secondary = [{ id: 'b' }, { id: 'c' }, { id: 'd' }];
  assert.deepEqual(mergeSearchResults(primary, secondary, 10).map((r) => r.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(mergeSearchResults(primary, secondary, 3).map((r) => r.id), ['a', 'b', 'c']);
  assert.deepEqual(mergeSearchResults([], secondary, 2).map((r) => r.id), ['b', 'c']);
});

test('inMemoryPaginate matches the API page/limit contract', () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({ id: String(i) }));
  const page1 = inMemoryPaginate(rows, 1, 10);
  assert.equal(page1.total, 25);
  assert.deepEqual(page1.rows.map((r) => r.id), ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
  const page3 = inMemoryPaginate(rows, 3, 10);
  assert.equal(page3.rows.length, 5);
  assert.deepEqual(inMemoryPaginate(rows, 4, 10).rows, []);
  // Hostile inputs clamp instead of throwing.
  assert.equal(inMemoryPaginate(rows, 0, 0).rows.length, 1);
  assert.equal(inMemoryPaginate(rows, 2, 500).rows.length, 0);
});
