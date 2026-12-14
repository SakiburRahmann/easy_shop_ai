import { Hono } from 'hono';
import type { Context } from 'hono';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MarketplaceSearchQuerySchema } from '@easyshop/shared';
import { withEdgeCache } from '../lib/edge-cache.js';
import { ApiError, jsonOk, parseQuery } from '../lib/errors.js';
import { mapProductRow, mapStoreRow, mapVariantRow } from '../lib/mappers.js';
import { sanitizeBrandFilter } from '../lib/query-sanitize.js';
import { buildPaginatedMeta, createAdminClient, getPaginationRange } from '../lib/supabase.js';
import { embedQuery, inMemoryPaginate, vectorToText } from '../lib/semantic.js';
import type { AppEnv } from '../lib/types.js';

export const marketplaceRoutes = new Hono<AppEnv>();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

marketplaceRoutes.get('/marketplace/home', async (c) => {
  return withEdgeCache(c, async () => {
  const admin = createAdminClient(c.env);
  const [featuredStores, trending, bestSelling, newArrivals, catRows] = await Promise.all([
    admin
      .from('stores')
      .select('*')
      .eq('status', 'active')
      .order('is_featured', { ascending: false })
      .order('rating_avg', { ascending: false })
      .order('sales_count', { ascending: false })
      .limit(8),
    admin
      .from('products')
      .select('*, stores!inner(name, slug, currency)')
      .eq('status', 'active')
      .eq('stores.status', 'active')
      .order('is_featured', { ascending: false })
      .order('sales_count', { ascending: false })
      .limit(12),
    admin
      .from('products')
      .select('*, stores!inner(name, slug, currency)')
      .eq('status', 'active')
      .eq('stores.status', 'active')
      .order('sales_count', { ascending: false })
      .order('rating_avg', { ascending: false })
      .limit(12),
    admin
      .from('products')
      .select('*, stores!inner(name, slug, currency)')
      .eq('status', 'active')
      .eq('stores.status', 'active')
      .order('created_at', { ascending: false })
      .limit(12),
    admin.from('products').select('category_id').eq('status', 'active').eq('stores.status', 'active').limit(1000),
  ]);

  const categoryCounts: Record<string, number> = {};
  for (const row of catRows.data ?? []) {
    const cid = String(row.category_id);
    categoryCounts[cid] = (categoryCounts[cid] ?? 0) + 1;
  }

  c.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
  return jsonOk(c, {
    featuredStores: (featuredStores.data ?? []).map(mapStoreRow),
    trendingProducts: (trending.data ?? []).map((r) => mapProductRow(r)),
    bestSellingProducts: (bestSelling.data ?? []).map((r) => mapProductRow(r)),
    newArrivals: (newArrivals.data ?? []).map((r) => mapProductRow(r)),
    categoryCounts,
  });
  });
});

marketplaceRoutes.get('/products', async (c) => {
  const q = parseQuery(c, MarketplaceSearchQuerySchema as never) as {
    q?: string;
    categoryId?: string;
    subcategoryId?: string;
    storeId?: string;
    brand?: string;
    fulfillmentType?: 'physical' | 'digital' | 'service';
    minPriceCents?: number;
    maxPriceCents?: number;
    minRating?: number;
    sort: 'relevance' | 'best_selling' | 'price_asc' | 'price_desc' | 'top_rated' | 'newest';
    page: number;
    limit: number;
  };

  const admin = createAdminClient(c.env);
  let query = admin
    .from('products')
    .select('*, stores!inner(name, slug, currency)', { count: 'exact' })
    .eq('status', 'active')
    .eq('stores.status', 'active');

  if (q.categoryId) query = query.eq('category_id', q.categoryId);
  if (q.subcategoryId) query = query.eq('subcategory_id', q.subcategoryId);
  if (q.storeId) query = query.eq('store_id', q.storeId);
  if (q.brand && q.brand.trim()) {
    // Hostile brand values (SQL/meta syntax) must 400 here — never reach
    // PostgREST/upstream WAF (live 500 leak, 2026-12-06, see lib/query-sanitize.ts).
    const brand = sanitizeBrandFilter(q.brand);
    if (!brand.ok) {
      throw new ApiError(400, 'INVALID_BRAND_FILTER', brand.reason);
    }
    query = query.ilike('brand', brand.value);
  }
  if (q.fulfillmentType) query = query.eq('fulfillment_type', q.fulfillmentType);
  if (q.minPriceCents !== undefined) query = query.gte('price_cents', q.minPriceCents);
  if (q.maxPriceCents !== undefined) query = query.lte('price_cents', q.maxPriceCents);
  if (q.minRating !== undefined) query = query.gte('rating_avg', q.minRating);

  if (q.q && q.q.trim()) {
    const safeTerm = q.q.trim().replace(/[,()]/g, ' ');
    query = query.or(
      `title.ilike.%${safeTerm}%,subtitle.ilike.%${safeTerm}%,brand.ilike.%${safeTerm}%,description.ilike.%${safeTerm}%`
    );
  }

  switch (q.sort) {
    case 'best_selling':
      query = query.order('sales_count', { ascending: false }).order('rating_avg', { ascending: false });
      break;
    case 'price_asc':
      query = query.order('price_cents', { ascending: true });
      break;
    case 'price_desc':
      query = query.order('price_cents', { ascending: false });
      break;
    case 'top_rated':
      query = query.order('rating_avg', { ascending: false }).order('rating_count', { ascending: false });
      break;
    case 'newest':
      query = query.order('created_at', { ascending: false });
      break;
    default:
      query = query.order('is_featured', { ascending: false }).order('sales_count', { ascending: false });
  }

  const { from, to } = getPaginationRange(q.page, q.limit);
  const { data, error, count } = await query.range(from, to);
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  // Zero exact hits is where the semantic pass earns its keep: `ilike` only
  // matches literal substrings, so "comfy running shoes" never finds
  // "Stride Cushioned Trainers" and "headphones under $50" never matches the
  // price filter at all. Embedding the query and asking pgvector for
  // facet-filtered neighbors fills the empty page instead of dead-ending the
  // shopper. Every failure mode (no credentials, model outage, RPC error)
  // degrades to the plain empty full-text result — never a 500.
  if ((count ?? 0) === 0 && q.q && q.q.trim()) {
    const semantic = await semanticProductSearch(c, admin, q);
    if (semantic) {
      c.header('Cache-Control', 'public, max-age=20, stale-while-revalidate=40');
      return semantic;
    }
  }

  c.header('Cache-Control', 'public, max-age=20, stale-while-revalidate=40');
  return jsonOk(
    c,
    (data ?? []).map((r) => mapProductRow(r)),
    200,
    buildPaginatedMeta(q.page, q.limit, count ?? (data ?? []).length)
  );
});

/** Facets the SQL semantic function does not cover; applied in JS instead. */
function passesRowFacets(
  row: { store_id?: string; brand?: string; fulfillment_type?: string; rating_avg?: number },
  q: { storeId?: string; brand?: string; fulfillmentType?: 'physical' | 'digital' | 'service'; minRating?: number }
): boolean {
  if (q.storeId && String(row.store_id) !== q.storeId) return false;
  if (q.brand && q.brand.trim() && String(row.brand ?? '').trim().toLowerCase() !== q.brand.trim().toLowerCase()) return false;
  if (q.fulfillmentType && row.fulfillment_type !== q.fulfillmentType) return false;
  if (q.minRating !== undefined && Number(row.rating_avg ?? 0) < q.minRating) return false;
  return true;
}

type ProductSort = 'relevance' | 'best_selling' | 'price_asc' | 'price_desc' | 'top_rated' | 'newest';

/** Mirror of the SQL ordering for the semantic rows, so ?sort= keeps working. */
function sortProductRows(rows: Record<string, unknown>[], sort: ProductSort): Record<string, unknown>[] {
  const num = (v: unknown) => Number(v ?? 0);
  const sorted = [...rows];
  switch (sort) {
    case 'price_asc':
      return sorted.sort((a, b) => num(a.price_cents) - num(b.price_cents));
    case 'price_desc':
      return sorted.sort((a, b) => num(b.price_cents) - num(a.price_cents));
    case 'top_rated':
      return sorted.sort((a, b) => num(b.rating_avg) - num(a.rating_avg) || num(b.rating_count) - num(a.rating_count));
    case 'newest':
      return sorted.sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
    case 'best_selling':
    case 'relevance':
    default:
      // `relevance` keeps the pgvector similarity order the RPC returned.
      return sorted;
  }
}

async function semanticProductSearch(
  c: Context<AppEnv>,
  admin: SupabaseClient,
  q: {
    q?: string;
    categoryId?: string;
    subcategoryId?: string;
    storeId?: string;
    brand?: string;
    fulfillmentType?: 'physical' | 'digital' | 'service';
    minPriceCents?: number;
    maxPriceCents?: number;
    minRating?: number;
    sort: ProductSort;
    page: number;
    limit: number;
  }
): Promise<Response | null> {
  if (!q.q) return null;
  const embedding = await embedQuery(q.q, c.env);
  if (!embedding) return null;

  const { data: matches, error } = await admin.rpc('match_products_semantic', {
    query_embedding: vectorToText(embedding),
    match_limit: 24,
    p_category_id: q.categoryId ?? null,
    p_subcategory_id: q.subcategoryId ?? null,
    p_min_price: q.minPriceCents ?? null,
    p_max_price: q.maxPriceCents ?? null,
  });
  if (error || !Array.isArray(matches) || matches.length === 0) return null;

  const ranked = matches as Array<{ id: string }>;
  const { data: rows, error: rowsError } = await admin
    .from('products')
    .select('*, stores!inner(name, slug, currency)')
    .eq('status', 'active')
    .eq('stores.status', 'active')
    .in('id', ranked.map((m) => String(m.id)));
  if (rowsError) return null;

  const byId = new Map((rows ?? []).map((row) => [String(row.id), row]));
  const ordered = sortProductRows(
    ranked.flatMap((m) => {
      const row = byId.get(String(m.id));
      return row && passesRowFacets(row as Record<string, unknown>, q) ? [row as Record<string, unknown>] : [];
    }),
    q.sort
  );

  const paged = inMemoryPaginate(ordered, q.page, q.limit);
  if (paged.total === 0) return null;
  return jsonOk(
    c,
    paged.rows.map((r) => mapProductRow(r)),
    200,
    { ...buildPaginatedMeta(q.page, q.limit, paged.total), semantic: true }
  );
}

/**
 * GET /products/facets — Amazon/Etsy-style filter facet counts.
 *
 * The storefront filter sidebar needs to show "how many results would I get
 * if I pick this category / brand / price bucket" — computed over the SAME
 * search state the results list uses. Established marketplaces render these
 * counts next to every filter; without them a sidebar is guesswork.
 *
 * Semantics (v1): category/subcategory counts deliberately EXCLUDE the
 * category filters, so shoppers see sibling categories with live counts
 * (classic faceted-search behavior). All other filters (q, store, fulfillment
 * type, price range, min rating) apply. Aggregation is capped at 1000 rows —
 * far beyond any real result page depth; counts say "up to" past that.
 */
const FACET_PRICE_BUCKETS = [
  { label: 'under_$25', min: 0, max: 2500 },
  { label: '$25_to_$50', min: 2500, max: 5000 },
  { label: '$50_to_$100', min: 5000, max: 10000 },
  { label: '$100_to_$250', min: 10000, max: 25000 },
  { label: '$250_and_up', min: 25000, max: null },
];

marketplaceRoutes.get('/products/facets', async (c) => {
  return withEdgeCache(c, async () => {
    const qRaw = (c.req.query('q') ?? '').trim();
    const q = qRaw.replace(/[,()]/g, ' ').slice(0, 80).trim();
    const storeId = c.req.query('storeId') ?? '';
    const fulfillmentType = c.req.query('fulfillmentType') ?? '';
    const minPriceCents = Number(c.req.query('minPriceCents'));
    const maxPriceCents = Number(c.req.query('maxPriceCents'));
    const minRating = Number(c.req.query('minRating'));

    const admin = createAdminClient(c.env);
    let query = admin
      .from('products')
      .select('category_id, subcategory_id, brand, price_cents, stores!inner(status)')
      .eq('status', 'active')
    .eq('stores.status', 'active');

    if (q) query = query.or(
      `title.ilike.%${q}%,subtitle.ilike.%${q}%,brand.ilike.%${q}%,description.ilike.%${q}%`
    );
    if (storeId && UUID_RE.test(storeId)) query = query.eq('store_id', storeId);
    if (fulfillmentType === 'physical' || fulfillmentType === 'digital' || fulfillmentType === 'service') {
      query = query.eq('fulfillment_type', fulfillmentType);
    }
    if (Number.isFinite(minPriceCents) && minPriceCents >= 0) query = query.gte('price_cents', minPriceCents);
    if (Number.isFinite(maxPriceCents) && maxPriceCents >= 0) query = query.lte('price_cents', maxPriceCents);
    if (Number.isFinite(minRating) && minRating > 0) query = query.gte('rating_avg', minRating);

    const { data: rows, error } = await query.limit(1000);
    if (error) throw new ApiError(500, 'DB_ERROR', error.message);

    const categoryCounts: Record<string, number> = {};
    const subcategoryCounts: Record<string, number> = {};
    const brandCounts: Record<string, number> = {};
    const bucketCounts = FACET_PRICE_BUCKETS.map((b) => ({ ...b, count: 0 }));

    for (const row of rows ?? []) {
      const cat = String(row.category_id);
      const sub = String(row.subcategory_id);
      const price = Number(row.price_cents) || 0;
      const brand = String(row.brand ?? '').trim();

      categoryCounts[cat] = (categoryCounts[cat] ?? 0) + 1;
      subcategoryCounts[sub] = (subcategoryCounts[sub] ?? 0) + 1;
      if (brand) brandCounts[brand] = (brandCounts[brand] ?? 0) + 1;
      for (const bucket of bucketCounts) {
        if (price >= bucket.min && (bucket.max === null || price < bucket.max)) {
          bucket.count += 1;
          break;
        }
      }
    }

    const brands = Object.entries(brandCounts)
      .map(([brand, count]) => ({ brand, count }))
      .sort((a, b) => b.count - a.count || a.brand.localeCompare(b.brand))
      .slice(0, 8);

    c.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    return jsonOk(c, {
      categories: categoryCounts,
      subcategories: subcategoryCounts,
      brands,
      priceBuckets: bucketCounts.map((b) => ({
        label: b.label,
        minPriceCents: b.min,
        maxPriceCents: b.max,
        count: b.count,
      })),
      meta: { q: q || null, totalScanned: (rows ?? []).length, capped: (rows ?? []).length >= 1000 },
    });
  });
});

marketplaceRoutes.get('/products/compare', async (c) => {
  const rawIds = c.req.query('ids') || '';
  const ids = rawIds
    .split(',')
    .map((s) => s.trim())
    .filter((s) => UUID_RE.test(s))
    .slice(0, 4);

  if (ids.length < 2) {
    throw new ApiError(400, 'INVALID_COMPARE_IDS', 'Provide 2 to 4 valid product IDs to compare');
  }

  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('products')
    .select('*, stores!inner(name, slug, currency), product_variants(*)')
    .in('id', ids)
    .eq('status', 'active')
    .eq('stores.status', 'active');

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, { products: (data ?? []).map((r) => mapProductRow(r)) });
});

/**
 * GET /search/suggest?q=<prefix>&limit=1..10 — lightweight autocomplete for
 * the storefront search bar, the way Amazon/Etsy suggest as you type.
 *
 * Deliberately lean: autocomplete fires on every keystroke, so this returns a
 * compact projection (no descriptions, variants, or full DTOs) and lets the
 * edge cache absorb repeat keystrokes. Matching is case-insensitive substring
 * over product title/brand and store name/tagline, ranked by sales then
 * rating. Invalid input fails fast with 400 before any DB roundtrip.
 *
 * Typo tolerance (2026-12-10): substring matching dead-ends a shopper on a
 * single-character typo — "hedphones" returned an empty dropdown while
 * "headphones" returned the right product. Established marketplaces never
 * dead-end autocomplete (Amazon's "did you mean" is the canonical pattern).
 * On ZERO exact hits, a pg_trgm word-similarity fallback pass matches the
 * query against the best-matching WORD of each title/name (word_similarity
 * 'hedphones'~'...Headphones' = 0.62; threshold 0.5), so one typo still
 * surfaces the intended product. Only runs on the empty path — the
 * keystroke hot path never pays for it. Degrades to the empty result on any
 * trigram error (extension missing, planner failure): never a 500.
 */
marketplaceRoutes.get('/search/suggest', async (c) => {
  return withEdgeCache(c, async () => {
    const rawQ = (c.req.query('q') ?? '').trim();
    // strip characters that would break the PostgREST or= syntax or act as
    // wildcards/escapes in an ilike pattern, collapse whitespace, cap length
    const q = rawQ
      .replace(/[,()\\]/g, ' ')
      .replace(/\s+/g, ' ')
      .slice(0, 60)
      .trim();
    if (q.length < 2) {
      throw new ApiError(400, 'INVALID_QUERY', 'Provide at least 2 characters to get suggestions');
    }

    const rawLimit = Number(c.req.query('limit'));
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.trunc(rawLimit), 10) : 6;

    const admin = createAdminClient(c.env);
    const pattern = `%${q.replace(/[%_]/g, (m) => `\\${m}`)}%`;

    const [prodRes, storeRes] = await Promise.all([
      admin
        .from('products')
        .select('id, slug, title, brand, price_cents, images, sales_count, stores!inner(name, slug)')
        .eq('status', 'active')
        .eq('stores.status', 'active')
        .or(`title.ilike.${pattern},brand.ilike.${pattern}`)
        .order('sales_count', { ascending: false })
        .order('rating_avg', { ascending: false })
        .limit(limit),
      admin
        .from('stores')
        .select('id, slug, name, tagline, logo_url, product_count')
        .eq('status', 'active')
        .or(`name.ilike.${pattern},tagline.ilike.${pattern}`)
        .order('sales_count', { ascending: false })
        .limit(limit),
    ]);

    if (prodRes.error) throw new ApiError(500, 'DB_ERROR', prodRes.error.message);
    if (storeRes.error) throw new ApiError(500, 'DB_ERROR', storeRes.error.message);

    // Rows from the exact pass; the trigram fallback (below) synthesizes the
    // same projection shape, so keep the arrays at the loose type both pass
    // produce. The mappers below already treat each row defensively.
    let prodRows: Record<string, unknown>[] = (prodRes.data ?? []) as Record<string, unknown>[];
    let storeRows: Record<string, unknown>[] = (storeRes.data ?? []) as Record<string, unknown>[];

    // Typo-tolerance fallback: only when BOTH exact passes found nothing —
    // the hot path (any exact hit) never pays for it. suggest_trgm_fallback
    // (migration 2011) uses pg_trgm word_similarity so a one-character typo
    // still matches the intended row (validated live: 'hedphones' ->
    // 'SonicPro ANC Wireless Headphones' at 0.615; threshold 0.5; gibberish
    // returns 0). Any RPC error degrades to the honest empty result —
    // never a 500.
    if (prodRows.length === 0 && storeRows.length === 0) {
      type SuggestRow = Record<string, unknown> & { kind: string };
      try {
        const { data: fallback, error: rpcError } = await admin.rpc('suggest_trgm_fallback', {
          p_query: q,
          p_limit: limit,
        });
        if (!rpcError && Array.isArray(fallback)) {
          for (const raw of fallback as SuggestRow[]) {
            const row = raw as unknown as Record<string, string>;
            if (row.kind === 'product') {
              prodRows = [...prodRows, {
                id: row.id,
                slug: row.slug,
                title: row.title,
                brand: row.brand ?? '',
                price_cents: row.price_cents,
                images: row.image ? [row.image] : [],
                sales_count: row.sales_count,
                stores: { name: row.store_name, slug: row.store_slug },
              }];
            } else {
              storeRows = [...storeRows, {
                id: row.id,
                slug: row.slug,
                name: row.title,
                tagline: row.brand ?? '',
                logo_url: row.image ?? null,
                product_count: 0,
              }];
            }
          }
        }
      } catch {
        // pg_trgm unavailable or RPC missing — keep the empty result.
      }
    }

    const products = prodRows.map((row) => {
      const storeRel = (row.stores as unknown as Record<string, unknown> | null) ?? null;
      const images = Array.isArray(row.images) ? row.images : [];
      return {
        id: String(row.id),
        slug: String(row.slug),
        title: String(row.title),
        brand: String(row.brand ?? ''),
        priceCents: Number(row.price_cents ?? 0),
        image: typeof images[0] === 'string' ? images[0] : null,
        ...(storeRel ? { storeName: String(storeRel.name), storeSlug: String(storeRel.slug) } : {}),
      };
    });
    const stores = storeRows.map((row) => ({
      id: String(row.id),
      slug: String(row.slug),
      name: String(row.name),
      tagline: String(row.tagline ?? ''),
      logoUrl: row.logo_url ?? null,
      productCount: Number(row.product_count ?? 0),
    }));

    c.header('Cache-Control', 'public, max-age=15, stale-while-revalidate=30');
    return jsonOk(c, {
      products,
      stores,
      meta: { q, productCount: products.length, storeCount: stores.length },
    });
  });
});

/**
 * GET /products/:idOrSlug/related — scored "related products" recommender.
 *
 * The PDP payload ships `crossSellProducts` (same store OR category, sales-
 * ranked). This standalone endpoint goes further and mimics what established
 * marketplaces surface under the product detail page (Amazon's related
 * widgets, Etsy's "You may also like"):
 *
 *   - same subcategory (+2) and category (+3) signal topical similarity
 *   - shared tags (+1 each, capped at 3) catch editorial niche overlaps
 *   - same store (+2) keeps shoppers inside the seller's catalog
 *   - is_featured (+1), rating_avg (0..1) and sales_count (0..1) break ties
 *
 * When the scored pool is thinner than the requested limit, trending
 * (featured first, then sales) active products fill the remainder so carousels
 * never render half-empty. Public + edge-cacheable: recommendations are
 * per-product, not per-user (personal recency lives at /me/recently-viewed).
 */
marketplaceRoutes.get('/products/:idOrSlug/related', async (c) => {
  return withEdgeCache(c, async () => {
    const idOrSlug = c.req.param('idOrSlug');
    const admin = createAdminClient(c.env);

    const rawLimit = Number(c.req.query('limit'));
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.trunc(rawLimit), 12) : 8;

    const srcBase = admin
      .from('products')
      .select('id, slug, store_id, category_id, subcategory_id, tags, rating_avg, sales_count, stores!inner(status)')
      .eq('status', 'active')
      .eq('stores.status', 'active')
      .limit(1);
    const srcQuery = UUID_RE.test(idOrSlug) ? srcBase.eq('id', idOrSlug) : srcBase.eq('slug', idOrSlug);
    const { data: srcRows, error: srcError } = await srcQuery;
    if (srcError) throw new ApiError(500, 'DB_ERROR', srcError.message);
    const src = (srcRows ?? [])[0];
    if (!src) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found');

    const sourceId = String(src.id);
    const categoryId = String(src.category_id);
    const subcategoryId = String(src.subcategory_id);
    const storeId = String(src.store_id);
    const srcTags: string[] = Array.isArray(src.tags) ? src.tags.map(String) : [];

    const { data: candidates, error } = await admin
      .from('products')
      .select('*, stores!inner(name, slug, currency), product_variants(*)')
      .eq('status', 'active')
      .eq('stores.status', 'active')
      .neq('id', sourceId)
      .or(`store_id.eq.${storeId},category_id.eq.${categoryId}`)
      .limit(48);
    if (error) throw new ApiError(500, 'DB_ERROR', error.message);

    // Defense in depth: "never recommend the source product itself" is the
    // core invariant of this rail — enforce it in JS, not only via the DB's
    // neq('id') filter above.
    const scored = (candidates ?? [])
      .filter((row) => String(row.id) !== sourceId)
      .map((row) => {
        let score = 0;
        if (String(row.category_id) === categoryId) score += 3;
        if (String(row.subcategory_id) === subcategoryId) score += 2;
        if (String(row.store_id) === storeId) score += 2;
        const rowTags: string[] = Array.isArray(row.tags) ? row.tags.map(String) : [];
        score += Math.min(rowTags.filter((t) => srcTags.includes(t)).length, 3);
        if (row.is_featured) score += 1;
        score += Math.min(Math.max(Number(row.rating_avg) || 0, 0), 5) / 5;
        score += Math.min(Number(row.sales_count) || 0, 100) / 100;
        return { row, score };
      });
    scored.sort(
      (a, b) =>
        b.score - a.score ||
        (Number(b.row.sales_count) || 0) - (Number(a.row.sales_count) || 0) ||
        (Number(b.row.rating_avg) || 0) - (Number(a.row.rating_avg) || 0)
    );
    const picked = scored.slice(0, limit);

    // Fill with trending when the scored pool is thinner than requested.
    let filledWithTrending = false;
    if (picked.length < limit) {
      const excluded = new Set([sourceId, ...picked.map((p) => String(p.row.id))]);
      const { data: filler, error: fillerError } = await admin
        .from('products')
        .select('*, stores!inner(name, slug, currency), product_variants(*)')
        .eq('status', 'active')
        .eq('stores.status', 'active')
        .order('is_featured', { ascending: false })
        .order('sales_count', { ascending: false })
        .limit(24);
      if (fillerError) throw new ApiError(500, 'DB_ERROR', fillerError.message);
      for (const row of filler ?? []) {
        if (picked.length >= limit) break;
        if (excluded.has(String(row.id))) continue;
        excluded.add(String(row.id));
        picked.push({ row, score: 0 });
        filledWithTrending = true;
      }
    }

    c.header('Cache-Control', 'public, max-age=20, stale-while-revalidate=40');
    return jsonOk(c, {
      products: picked.map((p) => mapProductRow(p.row)),
      meta: {
        sourceId,
        count: picked.length,
        limit,
        filledWithTrending,
      },
    });
  });
});

marketplaceRoutes.get('/products/:idOrSlug', async (c) => {
  const idOrSlug = c.req.param('idOrSlug');
  const admin = createAdminClient(c.env);

  let q = admin.from('products').select('*, stores!inner(*)').eq('status', 'active')
    .eq('stores.status', 'active');
  q = UUID_RE.test(idOrSlug) ? q.eq('id', idOrSlug) : q.eq('slug', idOrSlug);
  const { data: row, error } = await q.maybeSingle();

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!row) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found');

  const productId = String(row.id);
  const storeId = String(row.store_id);
  const storeRow = (row.stores as Record<string, unknown> | null) ?? null;

  const [varRes, revRes, qnaRes, crossRes, shippingProfileRes] = await Promise.all([
    admin
      .from('product_variants')
      .select('*')
      .eq('product_id', productId)
      .order('is_default', { ascending: false }),
    admin
      .from('product_reviews')
      .select('*, profiles(full_name, avatar_url)')
      .eq('product_id', productId)
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .limit(25),
    admin
      .from('product_qna')
      .select('*')
      .eq('product_id', productId)
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .limit(25),
    admin
      .from('products')
      .select('*, stores!inner(name, slug, currency), product_variants(*)')
      .eq('status', 'active')
      .eq('stores.status', 'active')
      .neq('id', productId)
      .or(`store_id.eq.${storeId},category_id.eq.${String(row.category_id)}`)
      .order('sales_count', { ascending: false })
      .limit(6),
    // RFC 006: the store's default shipping profile powers the PDP shipping
    // estimate. The catch keeps the PDP healthy if the table is unavailable
    // (degrades to no estimate, exactly as before this field existed).
    admin
      .from('shipping_profiles')
      .select('*')
      .eq('store_id', storeId)
      .eq('is_default', true)
      .maybeSingle()
      .then(
        (r) => r,
        () => ({ data: null, error: null })
      ),
  ]);

  // Helpfulness votes for the returned reviews (migration 2006). Skipped when
  // the product has no reviews; the catch keeps the PDP healthy if the table
  // is missing pre-migration (degrades to zero counts).
  const viewerId = c.get('userId');
  const reviewIds = (revRes.data ?? []).map((r) => String(r.id));
  const voteRes = reviewIds.length
    ? await admin
        .from('product_review_votes')
        .select('review_id, user_id, vote')
        .in('review_id', reviewIds)
        .then(
          (r) => r,
          () => ({ data: null, error: null })
        )
    : { data: null, error: null };

  const variants = (varRes.data ?? []).map(mapVariantRow);
  const product = mapProductRow(row, { store: storeRow, variants: varRes.data ?? [] });

  // Aggregate helpfulness counts per review (and preserve signed-in viewer vote)
  const voteTally = new Map<string, { helpful: number; notHelpful: number; userVote: 1 | -1 | null }>();
  for (const v of voteRes.data ?? []) {
    const rid = String(v.review_id);
    const tally = voteTally.get(rid) ?? { helpful: 0, notHelpful: 0, userVote: null };
    const val = Number(v.vote) >= 1 ? 1 : -1;
    if (val === 1) tally.helpful += 1;
    else tally.notHelpful += 1;
    if (viewerId && String(v.user_id ?? '') === viewerId) {
      tally.userVote = val;
    }
    voteTally.set(rid, tally);
  }

  c.header(
    'Cache-Control',
    viewerId ? 'private, max-age=0, must-revalidate' : 'public, max-age=20, stale-while-revalidate=40'
  );
  return jsonOk(c, {
    product,
    store: storeRow ? mapStoreRow(storeRow) : null,
    variants,
    reviews: (revRes.data ?? []).map((r) => {
      const p = r.profiles as Record<string, unknown> | null;
      const tally = voteTally.get(String(r.id)) ?? { helpful: 0, notHelpful: 0, userVote: null };
      return {
        id: r.id,
        rating: r.rating,
        title: r.title,
        body: r.body,
        verifiedPurchase: Boolean(r.verified_purchase),
        authorName: p?.full_name || 'Verified Shopper',
        authorAvatar: p?.avatar_url ?? null,
        createdAt: r.created_at,
        helpfulCount: tally.helpful,
        notHelpfulCount: tally.notHelpful,
        userVote: tally.userVote,
      };
    }),
    qna: (qnaRes.data ?? []).map((item) => ({
      id: item.id,
      question: item.question,
      answer: item.answer ?? null,
      answeredBy: item.answered_by ?? null,
      createdAt: item.created_at,
      answeredAt: item.answered_at ?? null,
    })),
    crossSellProducts: (crossRes.data ?? []).map((r) => mapProductRow(r)),
    // RFC 006 (additive): honest shipping expectation from the store's default
    // profile. Null when the store has none — the client renders nothing extra.
    shippingEstimate: (() => {
      const sp = shippingProfileRes.data as Record<string, unknown> | null;
      if (!sp) return null;
      return {
        estimatedDays: String(sp.estimated_days ?? '3-5 business days'),
        freeShippingThresholdCents:
          sp.free_shipping_threshold_cents != null ? Number(sp.free_shipping_threshold_cents) : null,
        flatRateCents: sp.flat_rate_cents != null ? Number(sp.flat_rate_cents) : null,
      };
    })(),
  });
});
