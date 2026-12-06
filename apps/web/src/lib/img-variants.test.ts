import assert from 'node:assert/strict';
import test from 'node:test';
import { thumbnailUrl } from './img-variants';

test('rewrites unsplash width while preserving crop and format params', () => {
  const out = thumbnailUrl('https://images.unsplash.com/photo-1?auto=format&fit=crop&w=1200&q=80', 640);
  assert.ok(out.includes('w=640'), out);
  assert.ok(out.includes('auto=format'), out);
  assert.ok(out.includes('fit=crop'), out);
  assert.ok(out.includes('q=80'), out);
});

test('adds default params when the url has none and keeps non-unsplash hosts untouched', () => {
  const added = thumbnailUrl('https://images.unsplash.com/photo-2', 320);
  assert.ok(added.includes('w=320'), added);
  assert.ok(added.includes('auto=format'), added);
  assert.ok(added.includes('fit=crop'), added);
  assert.ok(added.includes('q=70'), added);

  const supabase = thumbnailUrl(
    'https://svalsqonflrvtmvrnafa.supabase.co/storage/v1/object/public/product-images/x.jpg',
    640,
  );
  assert.equal(supabase, 'https://svalsqonflrvtmvrnafa.supabase.co/storage/v1/object/public/product-images/x.jpg');
});

test('passes through empty and malformed urls safely', () => {
  assert.equal(thumbnailUrl(null), '');
  assert.equal(thumbnailUrl(undefined), '');
  assert.equal(thumbnailUrl(''), '');
  assert.equal(thumbnailUrl('not a url'), 'not a url');
});
