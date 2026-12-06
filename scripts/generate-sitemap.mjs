#!/usr/bin/env node
/**
 * Generates apps/web/public/sitemap.xml at build time.
 *
 * The static sitemap shipped in #34 listed only the 5 chrome pages — merchant
 * storefronts (/store/<slug>) and products (/product/<slug>), the actual SEO
 * surface of a marketplace, were invisible to crawlers' sitemap discovery.
 * This script pulls the live catalog from the public API and emits the full
 * URL set, so every deploy keeps the sitemap current.
 *
 * - Env-overridable (matches #109/#122 conventions): APP_URL /
 *   NEXT_PUBLIC_APP_URL and API_URL / NEXT_PUBLIC_API_URL, production defaults.
 * - Atomic write: builds in memory, writes <file>.tmp then renames; on any
 *   API failure the EXISTING sitemap is left untouched and the build proceeds
 *   (a stale sitemap is better than a broken deploy).
 * - Deterministic output (sorted) so CI diffs stay clean.
 * - Respects the sitemap protocol caps (50,000 URLs) and logs the breakdown.
 *
 * Run: node scripts/generate-sitemap.mjs   (wired as apps/web `prebuild`)
 */

import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { writeFileSync, renameSync, statSync } from 'node:fs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'apps', 'web', 'public', 'sitemap.xml');

const APP_URL = (
  process.env.APP_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  'https://easyshopai.pages.dev'
).replace(/\/$/, '');

const API_URL = (
  process.env.API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'https://easyshop-api.easyshop-api.workers.dev'
).replace(/\/$/, '');

const MAX_URLS = 50_000;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 EasyShopSitemap/1.0';

const STATIC_PAGES = [
  { path: '/', changefreq: 'daily', priority: '1.0' },
  { path: '/search', changefreq: 'daily', priority: '0.9' },
  { path: '/stores', changefreq: 'daily', priority: '0.9' },
  { path: '/app', changefreq: 'weekly', priority: '0.8' },
  { path: '/sell', changefreq: 'weekly', priority: '0.7' },
  { path: '/compare', changefreq: 'weekly', priority: '0.6' },
];

/** Pure: one XML <url> block, escaped. */
export function urlEntry({ loc, lastmod, changefreq, priority }) {
  const esc = (s) => String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  const lines = ['  <url>', `    <loc>${esc(loc)}</loc>`];
  if (lastmod) lines.push(`    <lastmod>${esc(lastmod)}</lastmod>`);
  if (changefreq) lines.push(`    <changefreq>${esc(changefreq)}</changefreq>`);
  if (priority) lines.push(`    <priority>${esc(priority)}</priority>`);
  lines.push('  </url>');
  return lines.join('\n');
}

/** Pure: assemble the full sitemap XML from ordered sections. */
export function buildSitemapXml(staticPages, stores, products, appUrl = APP_URL) {
  const base = String(appUrl || APP_URL).replace(/\/$/, '');
  const entries = [];
  for (const p of staticPages) {
    entries.push(urlEntry({ loc: `${base}${p.path}`, changefreq: p.changefreq, priority: p.priority }));
  }
  for (const s of stores) {
    entries.push(urlEntry({
      loc: `${base}/store/${encodeURIComponent(s.slug)}`,
      lastmod: (s.createdAt || '').slice(0, 10) || undefined,
      changefreq: 'weekly',
      priority: '0.8',
    }));
  }
  for (const p of products) {
    entries.push(urlEntry({
      loc: `${base}/product/${encodeURIComponent(p.slug)}`,
      lastmod: (p.createdAt || '').slice(0, 10) || undefined,
      changefreq: 'daily',
      priority: '0.7',
    }));
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n');
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

/** Paginates a list endpoint (limit<=100) up to maxItems. Returns {items, total}. */
export async function fetchAll(path, listKey, maxItems) {
  const items = [];
  let total = null;
  for (let page = 1; items.length < maxItems; page++) {
    const d = await fetchJson(`${API_URL}/api/v1${path}${path.includes('?') ? '&' : '?'}limit=100&page=${page}`);
    if (!d?.ok) throw new Error(`API returned ok=false for ${path} page ${page}`);
    const data = d.data;
    const list = Array.isArray(data) ? data : (Array.isArray(data?.[listKey]) ? data[listKey] : []);
    const meta = d.meta || data?.meta || {};
    if (total === null) total = typeof meta.total === 'number' ? meta.total : null;
    items.push(...list);
    if (!list.length || (meta.totalPages && page >= meta.totalPages)) break;
  }
  return { items: items.slice(0, maxItems), total };
}

async function main() {
  const existing = (() => {
    try { return statSync(OUT).size; } catch { return 0; }
  })();

  let stores = [];
  let products = [];
  try {
    const s = await fetchAll('/stores?sort=newest', 'stores', MAX_URLS - STATIC_PAGES.length);
    const p = await fetchAll('/products?sort=newest', 'products', MAX_URLS - STATIC_PAGES.length - s.items.length);
    stores = s.items.filter((x) => x && typeof x.slug === 'string' && x.slug);
    products = p.items.filter((x) => x && typeof x.slug === 'string' && x.slug);
  } catch (err) {
    // Never break a deploy because the API blipped: keep the current sitemap.
    console.warn(`[sitemap] API fetch failed (${String(err).slice(0, 160)}) — keeping existing sitemap.xml (${existing} bytes)`);
    process.exit(0);
  }

  const bySlug = (a, b) => a.slug.localeCompare(b.slug);
  stores.sort(bySlug);
  products.sort(bySlug);

  const xml = buildSitemapXml(STATIC_PAGES, stores, products);
  const totalUrls = STATIC_PAGES.length + stores.length + products.length;

  writeFileSync(`${OUT}.tmp`, xml);
  renameSync(`${OUT}.tmp`, OUT);

  console.log(`[sitemap] wrote ${totalUrls} URLs (${STATIC_PAGES.length} static + ${stores.length} stores + ${products.length} products) -> ${OUT.replace(ROOT + '/', '')} [api=${API_URL}, app=${APP_URL}]`);
}

// Only execute when run directly (the test suite imports the pure functions).
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
