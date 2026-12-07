import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAllowedCorsOrigin,
  isAllowedMediaMimeType,
  isSafeHttpUrl,
  isValidUuid,
  parseCorsAllowlist,
} from './security.js';

test('isAllowedCorsOrigin accepts prod, preview, and local dev origins only', () => {
  assert.equal(isAllowedCorsOrigin('https://easyshopai.pages.dev'), true);
  assert.equal(isAllowedCorsOrigin('https://preview-123.easyshopai.pages.dev'), true);
  assert.equal(isAllowedCorsOrigin('http://localhost:3000'), true);
  assert.equal(isAllowedCorsOrigin('http://127.0.0.1:3100'), true);
  assert.equal(isAllowedCorsOrigin('https://evil.example.com'), false);
  assert.equal(isAllowedCorsOrigin('http://easyshopai.pages.dev'), false);
  assert.equal(isAllowedCorsOrigin('not-a-url'), false);
});

test('parseCorsAllowlist trims, dedupes, and drops empty entries', () => {
  assert.deepEqual(parseCorsAllowlist(' https://shop.example.com , https://shop.example.com,,'), [
    'https://shop.example.com',
  ]);
  assert.deepEqual(
    parseCorsAllowlist('https://a.dev,https://b.dev'),
    ['https://a.dev', 'https://b.dev']
  );
  assert.deepEqual(parseCorsAllowlist(undefined), []);
  assert.deepEqual(parseCorsAllowlist(''), []);
  assert.deepEqual(parseCorsAllowlist(null), []);
  assert.deepEqual(parseCorsAllowlist(['https://a.dev', ' ', 'https://b.dev']), [
    'https://a.dev',
    'https://b.dev',
  ]);
});

test('env-configured CORS origins are honored as exact matches', () => {
  const csv = 'https://shop.customdomain.com, https://admin.customdomain.com';
  assert.equal(isAllowedCorsOrigin('https://shop.customdomain.com', csv), true);
  assert.equal(isAllowedCorsOrigin('https://admin.customdomain.com', csv), true);
  // exact-match only: subdomains of an env entry are NOT auto-allowed
  assert.equal(isAllowedCorsOrigin('https://evil.shop.customdomain.com', csv), false);
  // scheme/port must match exactly too
  assert.equal(isAllowedCorsOrigin('http://shop.customdomain.com', csv), false);
  assert.equal(isAllowedCorsOrigin('https://shop.customdomain.com:8443', csv), false);
  // other origins still rejected, defaults still active
  assert.equal(isAllowedCorsOrigin('https://evil.example.com', csv), false);
  assert.equal(isAllowedCorsOrigin('https://easyshopai.pages.dev', csv), true);
});

test('env allowlist never grants a hostname-only or malformed entry', () => {
  assert.equal(isAllowedCorsOrigin('https://easyshopai.pages.dev.evil.com', 'easyshopai.pages.dev'), false);
  assert.equal(isAllowedCorsOrigin('easyshopai.pages.dev', 'easyshopai.pages.dev'), false);
  assert.equal(isAllowedCorsOrigin('https://shop.customdomain.com', ''), false);
});


test('isAllowedMediaMimeType blocks SVG and HTML stored XSS payloads', () => {
  assert.equal(isAllowedMediaMimeType('image/png'), true);
  assert.equal(isAllowedMediaMimeType('image/jpeg; charset=binary'), true);
  assert.equal(isAllowedMediaMimeType('image/webp'), true);
  assert.equal(isAllowedMediaMimeType('application/pdf'), true);
  assert.equal(isAllowedMediaMimeType('image/svg+xml'), false);
  assert.equal(isAllowedMediaMimeType('text/html'), false);
  assert.equal(isAllowedMediaMimeType('application/javascript'), false);
});

test('isValidUuid checks v1-v5 UUIDs strictly', () => {
  assert.equal(isValidUuid('11111111-1111-4111-8111-111111111101'), true);
  assert.equal(isValidUuid('not-a-uuid'), false);
  assert.equal(isValidUuid(''), false);
});

test('isSafeHttpUrl allows http/https and rejects javascript/data', () => {
  assert.equal(isSafeHttpUrl('https://cdn.example.com/a.png'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
});
