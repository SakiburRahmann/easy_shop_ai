import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAllowedCorsOrigin,
  isAllowedMediaMimeType,
  isSafeHttpUrl,
  isValidUuid,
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
