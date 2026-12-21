import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAllowedCorsOrigin,
  isAllowedMediaMimeType,
  isSafeHttpUrl,
  isValidUuid,
  parseCorsAllowlist,
  verifyMediaMagicBytes,
} from './security.js';

const hex = (s: string): Uint8Array =>
  new Uint8Array(s.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
const pad = (bytes: Uint8Array, total: number): Uint8Array => {
  const out = new Uint8Array(total);
  out.set(bytes);
  for (let i = bytes.length; i < total; i++) out[i] = 0x41; // filler 'A'
  return out;
};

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

test('verifyMediaMagicBytes accepts real signatures for every allowlisted type', () => {
  // PNG
  assert.equal(verifyMediaMagicBytes('image/png', pad(hex('89504e470d0a1a0a'), 64)), true);
  // JPEG (plain JFIF + EXIF variant both start FF D8 FF)
  assert.equal(verifyMediaMagicBytes('image/jpeg', pad(hex('ffd8ffe000104a464946'), 64)), true);
  assert.equal(verifyMediaMagicBytes('image/jpg', pad(hex('ffd8ffe1004545786966'), 64)), true);
  // GIF87a / GIF89a
  assert.equal(verifyMediaMagicBytes('image/gif', pad(new TextEncoder().encode('GIF87a'), 64)), true);
  assert.equal(verifyMediaMagicBytes('image/gif', pad(new TextEncoder().encode('GIF89a'), 64)), true);
  // WebP: RIFF....WEBP
  assert.equal(verifyMediaMagicBytes('image/webp', pad(hex('524946462400000057454250'), 64)), true);
  // AVIF: ....ftyp avif / avis brands
  assert.equal(verifyMediaMagicBytes('image/avif', pad(hex('000000006674797061766966'), 64)), true);
  assert.equal(verifyMediaMagicBytes('image/avif', pad(hex('000000006674797061766973'), 64)), true);
  // PDF
  assert.equal(verifyMediaMagicBytes('application/pdf', pad(new TextEncoder().encode('%PDF-1.7'), 64)), true);
  // charset suffix on the MIME is normalized like the allowlist does
  assert.equal(verifyMediaMagicBytes('image/png; charset=binary', pad(hex('89504e470d0a1a0a'), 64)), true);
});

test('verifyMediaMagicBytes rejects mismatched, spoofed, and truncated payloads', () => {
  const png = pad(hex('89504e470d0a1a0a'), 64);
  const jpeg = pad(hex('ffd8ffe000104a464946'), 64);
  const pdf = pad(new TextEncoder().encode('%PDF-1.7'), 64);

  // declared type does not match the payload signature
  assert.equal(verifyMediaMagicBytes('image/jpeg', png), false);
  assert.equal(verifyMediaMagicBytes('image/png', jpeg), false);
  assert.equal(verifyMediaMagicBytes('image/png', pdf), false);

  // scriptable polyglot content claiming an allowed image type
  const html = new TextEncoder().encode('<script>alert(1)</script><!-- pad pad pad');
  assert.equal(verifyMediaMagicBytes('image/png', html), false);
  assert.equal(verifyMediaMagicBytes('image/jpeg', html), false);
  assert.equal(verifyMediaMagicBytes('application/pdf', html), false);

  // truncated / undersized payloads fail closed (12-byte floor)
  assert.equal(verifyMediaMagicBytes('image/png', hex('89504e470d0a1a0a')), false);
  assert.equal(verifyMediaMagicBytes('application/pdf', new TextEncoder().encode('%PDF-')), false);
  assert.equal(verifyMediaMagicBytes('image/png', new Uint8Array(0)), false);
  assert.equal(verifyMediaMagicBytes('image/png', null), false);
  assert.equal(verifyMediaMagicBytes('image/png', undefined), false);

  // spoofed header patched onto non-matching body is still caught per-type:
  const gifSpoof = new Uint8Array(64);
  gifSpoof.set(new TextEncoder().encode('GIF89a'), 0);
  gifSpoof.fill(0x3c, 6); // '<' — HTML inside
  assert.equal(verifyMediaMagicBytes('image/gif', gifSpoof), true); // header matches => gate passes (MIME allowlist remains the outer layer)
  // but a wrong header byte fails
  gifSpoof[3] = 0x30; // 'GIF09a' — neither GIF87a nor GIF89a
  assert.equal(verifyMediaMagicBytes('image/gif', gifSpoof), false);

  // unknown / blocked MIME types never verify even with a matching prefix
  assert.equal(verifyMediaMagicBytes('image/svg+xml', pad(hex('89504e470d0a1a0a'), 64)), false);
  assert.equal(verifyMediaMagicBytes('text/html', pad(hex('89504e470d0a1a0a'), 64)), false);
  assert.equal(verifyMediaMagicBytes('', pad(hex('89504e470d0a1a0a'), 64)), false);
  assert.equal(verifyMediaMagicBytes(undefined, pad(hex('89504e470d0a1a0a'), 64)), false);
});
