/**
 * CSP coverage guard (HANDOFF_LOG backlog #5).
 *
 * The Pages CSP lives in apps/web/public/_headers. It has stayed tight because
 * every external origin was added deliberately; this test keeps it that way.
 * It scans all web source files for literal `https://host` references and
 * asserts each host is either:
 *   - an internal/first-party host, or
 *   - covered by a STRICT CSP fetch directive (script/style/font/connect-src).
 *
 * `img-src https:` is deliberately NOT accepted as coverage: it is open by
 * design (sellers embed arbitrary https image hosts at runtime, which no
 * static scan can enumerate), so accepting it here would make the guard
 * vacuous. A new code-literal origin must instead be a conscious edit to
 * apps/web/public/_headers — runtime-only hosts stay data, not code.
 *
 * When this test fails after adding a new dependency (webfont CDN, analytics
 * beacon, chat widget...), add the origin to the right directive in
 * apps/web/public/_headers — or, better, keep the asset first-party.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HEADERS_FILE = join(WEB_ROOT, 'public', '_headers');

const FIRST_PARTY_HOSTS = new Set([
  'easyshopai.pages.dev',
  'easyshop-api.easyshop-api.workers.dev',
  'svalsqonflrvtmvrnafa.supabase.co',
]);

/** Hosts excluded from the scan: docs/spec URLs, semantic markup, comments. */
const IGNORED_HOSTS = new Set([
  'schema.org',
  'www.w3.org',
  'github.com',
  'nextjs.org',
  'react.dev',
  'vercel.com',
  'tailwindcss.com',
  'lucide.dev',
  'developer.mozilla.org',
  'cloudflare.com',
  'developers.cloudflare.com',
  'unsplash.com',
  'images.unsplash.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'example.com',
  'localhost',
  // Off-platform contact deep links (owner directive 09:28Z slice): these are
  // pure <a href> NAVIGATIONS out of the app — the browser leaves the page, so
  // no fetch-directive (script/style/font/connect/frame) governs them and
  // widening any of those directives to cover them would only weaken the CSP.
  // The storefront never fetches, embeds or frames these hosts.
  'wa.me',
  'm.me',
  // Business info block (owner directive 09:28Z slice): the "Open in Maps"
  // link is a pure <a href> NAVIGATION to a Google search for the seller's
  // own address — the visitor leaves the page by clicking, no fetch/embed/
  // frame of google.com ever happens from our pages (that is exactly why the
  // block ships a link, not a third-party map iframe).
  'www.google.com',
  // Social profile destinations (same slice): the footer renders seller-
  // configured https profiles as plain <a href> navigations, and the settings
  // UI shows https placeholder examples. The storefront never fetches,
  // embeds or frames these hosts — they are click-out destinations only.
  'instagram.com',
  'facebook.com',
  'x.com',
  'youtube.com',
  'linkedin.com',
]);

function parseCspDirectives(raw: string): Map<string, string[]> {
  const line = raw
    .split('\n')
    .find((l) => l.includes('Content-Security-Policy:'));
  assert.ok(line, '_headers must ship a Content-Security-Policy');
  const policy = line.slice(line.indexOf(':') + 1).trim();
  const map = new Map<string, string[]>();
  for (const part of policy.split(';')) {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    const directive = tokens[0];
    if (tokens.length === 0 || directive === undefined) continue;
    map.set(directive, tokens.slice(1));
  }
  return map;
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === 'node_modules' || entry === '.next' || entry === 'out') continue;
      walk(full, out);
    } else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) {
      // *.test.* files are fixture land (fake hosts like img.example) and are
      // never shipped to a browser — runtime source only.
      out.push(full);
    }
  }
  return out;
}

function isCoveredBy(token: string, directiveValues: string[]): boolean {
  return directiveValues.some(
    (v) =>
      v === '*' ||
      v === 'https:' ||
      v === 'https://*' ||
      v.replace(/^https?:\/\//, '') === token,
  );
}

test('every external https origin referenced by web source is CSP-covered', () => {
  const csp = parseCspDirectives(readFileSync(HEADERS_FILE, 'utf8'));
  // Strict directives only — img-src https: is open by design and would make
  // this check vacuous (see file docstring).
  const strictDirectives = ['script-src', 'style-src', 'font-src', 'connect-src', 'frame-src'];
  const violations: string[] = [];

  for (const file of walk(join(WEB_ROOT, 'src'))) {
    const text = readFileSync(file, 'utf8');
    const hosts = new Set<string>();
    for (const match of text.matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
      const host = match[1];
      if (host) hosts.add(host.toLowerCase());
    }
    for (const host of hosts) {
      if (FIRST_PARTY_HOSTS.has(host) || IGNORED_HOSTS.has(host)) continue;
      if (host.endsWith('.pages.dev') || host.endsWith('.workers.dev') || host.endsWith('.supabase.co')) {
        continue; // project-internal variants
      }
      const covered = strictDirectives.some((d) => isCoveredBy(host, csp.get(d) ?? []));
      if (!covered) {
        violations.push(
          `${host} (in ${file.replace(WEB_ROOT, '')}) is not covered by script/style/font/connect-src — add it to the right directive in apps/web/public/_headers`,
        );
      }
    }
  }

  assert.deepEqual(violations, []);
});

test('the deployed CSP keeps its hardening baseline', () => {
  const csp = parseCspDirectives(readFileSync(HEADERS_FILE, 'utf8'));
  for (const directive of ['frame-ancestors', 'base-uri', 'object-src', 'connect-src']) {
    assert.ok(csp.has(directive), `CSP must keep ${directive}`);
  }
  assert.ok((csp.get('frame-ancestors') ?? []).includes("'none'"), 'frame-ancestors none');
  assert.ok((csp.get('object-src') ?? []).includes("'none'"), 'object-src none');
  // The AI widget + realtime need these two; make sure nobody trims them.
  const connect = csp.get('connect-src') ?? [];
  assert.ok(connect.some((v) => v.includes('supabase.co')), 'connect-src covers Supabase');
  assert.ok(connect.some((v) => v.includes('workers.dev')), 'connect-src covers the Worker API');
});
