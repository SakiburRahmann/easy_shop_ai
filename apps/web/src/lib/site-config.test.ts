import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_API_ORIGIN,
  DEFAULT_SITE_ORIGIN,
  DEFAULT_SUPABASE_ORIGIN,
  absoluteUrl,
  normalizeOrigin,
  resolveSiteConfig,
  storeUrl,
  supabaseImageHost,
} from './site-config';

test('normalizeOrigin trims, strips trailing slashes and assumes https', () => {
  assert.equal(normalizeOrigin('  https://example.com/  '), 'https://example.com');
  assert.equal(normalizeOrigin('example.com///'), 'https://example.com');
  assert.equal(normalizeOrigin('https://example.com/path?q=1#frag'), 'https://example.com');
  assert.equal(normalizeOrigin('http://localhost:3000/'), 'http://localhost:3000');
});

test('normalizeOrigin rejects empty and non-http(s) input', () => {
  assert.equal(normalizeOrigin(undefined), null);
  assert.equal(normalizeOrigin('   '), null);
  assert.equal(normalizeOrigin('ftp://files.example.com'), null);
  assert.equal(normalizeOrigin('javascript:alert(1)'), null);
  assert.equal(normalizeOrigin('::::not-a-url'), null);
});

test('resolveSiteConfig falls back to the documented production origins', () => {
  const config = resolveSiteConfig({});
  assert.deepEqual(config, {
    siteOrigin: DEFAULT_SITE_ORIGIN,
    apiOrigin: DEFAULT_API_ORIGIN,
    supabaseOrigin: DEFAULT_SUPABASE_ORIGIN,
  });
});

test('resolveSiteConfig honors env overrides (custom domain scenario)', () => {
  const config = resolveSiteConfig({
    NEXT_PUBLIC_APP_URL: 'https://shop.mybrand.com',
    NEXT_PUBLIC_API_URL: 'https://api.mybrand.com',
    NEXT_PUBLIC_SUPABASE_URL: 'https://abcd.supabase.co',
  });
  assert.deepEqual(config, {
    siteOrigin: 'https://shop.mybrand.com',
    apiOrigin: 'https://api.mybrand.com',
    supabaseOrigin: 'https://abcd.supabase.co',
  });
});

test('resolveSiteConfig ignores blank/garbage env values and falls back', () => {
  const config = resolveSiteConfig({
    NEXT_PUBLIC_APP_URL: '   ',
    NEXT_PUBLIC_API_URL: '::::nope',
    NEXT_PUBLIC_SUPABASE_URL: undefined,
  });
  assert.equal(config.siteOrigin, DEFAULT_SITE_ORIGIN);
  assert.equal(config.apiOrigin, DEFAULT_API_ORIGIN);
  assert.equal(config.supabaseOrigin, DEFAULT_SUPABASE_ORIGIN);
});

test('absoluteUrl joins origin and path without double slashes', () => {
  assert.equal(absoluteUrl('https://x.com', '/store/a'), 'https://x.com/store/a');
  assert.equal(absoluteUrl('https://x.com/', 'store/a'), 'https://x.com/store/a');
  assert.equal(absoluteUrl('https://x.com', '/search?q=chair'), 'https://x.com/search?q=chair');
});

test('storeUrl builds the public storefront URL on the resolved site origin', () => {
  assert.equal(storeUrl('soniclabs-audio'), `${DEFAULT_SITE_ORIGIN}/store/soniclabs-audio`);
});

test('supabaseImageHost extracts the bare hostname', () => {
  assert.equal(supabaseImageHost(), 'svalsqonflrvtmvrnafa.supabase.co');
});
