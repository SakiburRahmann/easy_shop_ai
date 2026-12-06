#!/usr/bin/env node
/**
 * Unit tests for the pure sitemap builder (node --test).
 * Run: node --test scripts/generate-sitemap.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSitemapXml, urlEntry } from './generate-sitemap.mjs';

const APP_URL = 'https://example.pages.dev';

test('urlEntry escapes XML-special characters in loc', () => {
  const xml = urlEntry({ loc: 'https://example.pages.dev/product/a&b<c>"d' });
  assert.match(xml, /<loc>https:\/\/example\.pages\.dev\/product\/a&amp;b&lt;c&gt;&quot;d<\/loc>/);
});

test('urlEntry omits empty lastmod but keeps changefreq/priority', () => {
  const xml = urlEntry({ loc: 'https://x.dev/', lastmod: '', changefreq: 'daily', priority: '1.0' });
  assert.ok(!xml.includes('lastmod'));
  assert.match(xml, /<changefreq>daily<\/changefreq>/);
  const xml2 = urlEntry({ loc: 'https://x.dev/', lastmod: '2026-12-06' });
  assert.match(xml2, /<lastmod>2026-12-06<\/lastmod>/);
});

test('buildSitemapXml emits static pages, store and product URLs in order', () => {
  const xml = buildSitemapXml(
    [{ path: '/', changefreq: 'daily', priority: '1.0' }, { path: '/search', changefreq: 'daily', priority: '0.9' }],
    [{ slug: 'zeta-shop', createdAt: '2026-12-01T10:00:00Z' }, { slug: 'alpha-shop', createdAt: '' }],
    [{ slug: 'wool-coat', createdAt: '2026-12-05T00:00:00Z' }],
    'https://example.pages.dev'
  );
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(locs, [
    'https://example.pages.dev/',
    'https://example.pages.dev/search',
    'https://example.pages.dev/store/zeta-shop',
    'https://example.pages.dev/store/alpha-shop',
    'https://example.pages.dev/product/wool-coat',
  ]);
  // createdAt -> lastmod (date part), empty createdAt -> no lastmod
  assert.match(xml, /<lastmod>2026-12-01<\/lastmod>/);
  assert.match(xml, /<lastmod>2026-12-05<\/lastmod>/);
  assert.match(xml, /<\/urlset>\n$/);
  // well-formed pair count
  assert.equal((xml.match(/<url>/g) || []).length, 5);
  assert.equal((xml.match(/<\/url>/g) || []).length, 5);
});

test('buildSitemapXml encodes slugs but preserves readable path', () => {
  const xml = buildSitemapXml([], [{ slug: 'café-shop' }], [], 'https://example.pages.dev');
  assert.ok(xml.includes('/store/caf%C3%A9-shop'));
});
