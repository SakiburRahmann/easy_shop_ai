import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FALLBACK_PRODUCT_IMAGE,
  DEFAULT_FALLBACK_STORE_COVER,
  pickFirstImageUri,
  resolveFallbackImageryConfig,
  resolveProductGalleryUris,
  resolveProductImageUri,
  resolveStoreCoverUri,
  sanitizeImageUri,
} from './config';

test('sanitizeImageUri accepts http(s), data:image, and file URIs while rejecting unsafe or blank inputs', () => {
  assert.equal(sanitizeImageUri('  https://cdn.example.com/a.jpg  '), 'https://cdn.example.com/a.jpg');
  assert.equal(sanitizeImageUri('http://localhost:3000/img.png'), 'http://localhost:3000/img.png');
  assert.equal(sanitizeImageUri('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  assert.equal(sanitizeImageUri('file:///tmp/photo.jpg'), 'file:///tmp/photo.jpg');
  assert.equal(sanitizeImageUri('   '), null);
  assert.equal(sanitizeImageUri('javascript:alert(1)'), null);
  assert.equal(sanitizeImageUri('/relative/path.png'), null);
  assert.equal(sanitizeImageUri(null), null);
});

test('resolveFallbackImageryConfig reads env overrides when valid and falls back to defaults', () => {
  const defaults = resolveFallbackImageryConfig({});
  assert.equal(defaults.productImage, DEFAULT_FALLBACK_PRODUCT_IMAGE);
  assert.equal(defaults.storeCover, DEFAULT_FALLBACK_STORE_COVER);

  const custom = resolveFallbackImageryConfig({
    EXPO_PUBLIC_FALLBACK_PRODUCT_IMAGE: 'https://assets.acme.com/product.png',
    EXPO_PUBLIC_FALLBACK_STORE_COVER: 'https://assets.acme.com/cover.png',
  });
  assert.equal(custom.productImage, 'https://assets.acme.com/product.png');
  assert.equal(custom.storeCover, 'https://assets.acme.com/cover.png');

  const invalid = resolveFallbackImageryConfig({
    EXPO_PUBLIC_FALLBACK_PRODUCT_IMAGE: 'javascript:evil()',
    EXPO_PUBLIC_FALLBACK_STORE_COVER: '   ',
  });
  assert.equal(invalid.productImage, DEFAULT_FALLBACK_PRODUCT_IMAGE);
  assert.equal(invalid.storeCover, DEFAULT_FALLBACK_STORE_COVER);
});

test('pickFirstImageUri and resolveProductImageUri skip invalid entries and fall back cleanly', () => {
  assert.equal(pickFirstImageUri(['  ', null, 'https://cdn.example.com/p1.jpg']), 'https://cdn.example.com/p1.jpg');
  assert.equal(pickFirstImageUri(['', 'not-a-url']), null);
  assert.equal(resolveProductImageUri([], 'https://fallback.example/p.jpg'), 'https://fallback.example/p.jpg');
  assert.equal(resolveProductImageUri(['https://cdn.example.com/p2.jpg']), 'https://cdn.example.com/p2.jpg');
});

test('resolveProductGalleryUris returns sanitized non-empty array or single fallback', () => {
  assert.deepEqual(
    resolveProductGalleryUris([' ', 'https://cdn.example.com/1.jpg', 'javascript:x', 'https://cdn.example.com/2.jpg']),
    ['https://cdn.example.com/1.jpg', 'https://cdn.example.com/2.jpg'],
  );
  assert.deepEqual(
    resolveProductGalleryUris(['   ', null], 'https://fallback.example/p.jpg'),
    ['https://fallback.example/p.jpg'],
  );
});

test('resolveStoreCoverUri returns valid cover or store fallback', () => {
  assert.equal(resolveStoreCoverUri(' https://cdn.example.com/store.jpg '), 'https://cdn.example.com/store.jpg');
  assert.equal(resolveStoreCoverUri(null, 'https://fallback.example/store.jpg'), 'https://fallback.example/store.jpg');
});
