function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatLastMod(raw?: string | null): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export interface SitemapStoreEntry {
  slug?: string | null;
  updatedAt?: string | null;
}

export interface SitemapProductEntry {
  slug?: string | null;
  updatedAt?: string | null;
}

/** One published blog post: /store/<storeSlug>/blog/<postSlug> (migration 2026). */
export interface SitemapPostEntry {
  storeSlug?: string | null;
  postSlug?: string | null;
  updatedAt?: string | null;
}

const STATIC_ROUTES: Array<{ path: string; changefreq: string; priority: string }> = [
  { path: '/', changefreq: 'daily', priority: '1.0' },
  { path: '/search', changefreq: 'daily', priority: '0.9' },
  { path: '/stores', changefreq: 'daily', priority: '0.9' },
  { path: '/compare', changefreq: 'weekly', priority: '0.6' },
  { path: '/sell', changefreq: 'weekly', priority: '0.7' },
  { path: '/themes', changefreq: 'weekly', priority: '0.7' },
  { path: '/app', changefreq: 'weekly', priority: '0.7' },
];

export function buildSitemapXml(input: {
  siteOrigin: string;
  stores?: SitemapStoreEntry[];
  products?: SitemapProductEntry[];
  posts?: SitemapPostEntry[];
}): string {
  const baseOrigin = input.siteOrigin.replace(/\/+$/, '');
  const seen = new Set<string>();
  const rows: string[] = [];

  const pushEntry = (
    path: string,
    changefreq: string,
    priority: string,
    lastmod?: string | null
  ) => {
    const loc = `${baseOrigin}${path.startsWith('/') ? path : `/${path}`}`;
    if (seen.has(loc)) return;
    seen.add(loc);
    const lm = formatLastMod(lastmod);
    rows.push(
      [
        '  <url>',
        `    <loc>${escapeXml(loc)}</loc>`,
        ...(lm ? [`    <lastmod>${escapeXml(lm)}</lastmod>`] : []),
        `    <changefreq>${changefreq}</changefreq>`,
        `    <priority>${priority}</priority>`,
        '  </url>',
      ].join('\n')
    );
  };

  for (const r of STATIC_ROUTES) {
    pushEntry(r.path, r.changefreq, r.priority);
  }

  for (const st of input.stores ?? []) {
    const slug = st.slug?.trim();
    if (!slug) continue;
    pushEntry(`/store/${encodeURIComponent(slug)}`, 'daily', '0.8', st.updatedAt);
  }

  for (const prod of input.products ?? []) {
    const slug = prod.slug?.trim();
    if (!slug) continue;
    pushEntry(`/product/${encodeURIComponent(slug)}`, 'daily', '0.8', prod.updatedAt);
  }

  // Blog posts (migration 2026): only stores with PUBLISHED posts contribute
  // rows — the API sitemap endpoint already filters, so an empty/missing
  // posts array simply means no blog URLs exist yet.
  for (const post of input.posts ?? []) {
    const storeSlug = post.storeSlug?.trim();
    const postSlug = post.postSlug?.trim();
    if (!storeSlug || !postSlug) continue;
    pushEntry(
      `/store/${encodeURIComponent(storeSlug)}/blog/${encodeURIComponent(postSlug)}`,
      'monthly',
      '0.6',
      post.updatedAt
    );
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...rows,
    '</urlset>',
    '',
  ].join('\n');
}

export function buildRobotsTxt(siteOrigin: string): string {
  const baseOrigin = siteOrigin.replace(/\/+$/, '');
  // robots.txt now Disallows ONLY the auth entry pages: every other private
  // surface (/order /orders /seller via #224, /cart /checkout /wishlist
  // /account /admin here) is served by its Pages Function WITH `robots:
  // noindex, follow` meta — and Google's documented guidance is that a
  // robots.txt block prevents crawlers from ever SEEING that noindex, making
  // blocked + indexable the worst combination (2026-12-08 SEO audit).
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /login',
    'Disallow: /register',
    '',
    `Sitemap: ${baseOrigin}/sitemap.xml`,
    '',
  ].join('\n');
}
