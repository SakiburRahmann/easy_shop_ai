import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTENT_KINDS,
  validateContentForm,
  type ContentFormInput,
} from './seller-content.js';

function form(overrides: Partial<ContentFormInput> = {}): ContentFormInput {
  return {
    kind: 'policy',
    title: 'Shipping Policy',
    body: 'We ship in 2-4 days.',
    slug: '',
    mediaUrl: '',
    isPublished: true,
    ...overrides,
  };
}

test('kind list matches the server enum (order tuned for the mobile picker)', () => {
  assert.deepEqual([...CONTENT_KINDS], ['announcement', 'policy', 'page', 'media']);
});

test('validateContentForm accepts a minimal policy and trims fields', () => {
  const result = validateContentForm(form({ title: '  Shipping Policy  ' }));
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.payload.title, 'Shipping Policy', 'whitespace trimmed');
    assert.equal(result.payload.isPublished, true);
    assert.equal(result.payload.slug, undefined, 'blank slug omitted');
    assert.equal(result.payload.mediaUrl, undefined, 'blank media omitted');
  }
});

test('validateContentForm keeps slug + media when provided', () => {
  const result = validateContentForm(
    form({ kind: 'media', slug: 'lookbook-1', mediaUrl: 'https://cdn.example.com/x.jpg' })
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.payload.slug, 'lookbook-1');
    assert.equal(result.payload.mediaUrl, 'https://cdn.example.com/x.jpg');
  }
});

test('validateContentForm rejects bad kind, empty title, and unsafe media URL', () => {
  const badKind = validateContentForm(form({ kind: 'meme' }));
  assert.equal(badKind.ok, false);
  assert.ok(badKind.error.includes('kind'));

  const noTitle = validateContentForm(form({ title: '   ' }));
  assert.equal(noTitle.ok, false);
  assert.ok(noTitle.error.includes('title'));

  const badUrl = validateContentForm(form({ mediaUrl: 'javascript:alert(1)' }));
  assert.equal(badUrl.ok, false, 'SafeUrlSchema must reject script URLs');
});

test('validateContentForm rejects oversized body', () => {
  const result = validateContentForm(form({ body: 'x'.repeat(20001) }));
  assert.equal(result.ok, false);
  assert.ok(result.error.includes('body'));
});
