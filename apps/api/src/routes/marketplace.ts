/**
 * Marketplace customer-facing catalog endpoints.
 *   GET /marketplace/home                 — homepage rails
 *   GET /marketplace/products             — search + facet filters + pagination
 *   GET /marketplace/products/:slug       — PDP (variants, related, stock, tiers)
 *   GET /marketplace/products/:slug/reviews — product reviews
 *   GET /marketplace/compare              — 2..4 product side-by-side comparison
 *   GET /marketplace/categories           — exact PRD taxonomy
 */
import { Hono } from 'hono';
import type { Env, Variables } from '../types';
import { ok, okPage, notFound } from '../lib/http';
import { paginationQuery } from '../lib/pagination';
import {
  getQuery, reader, toPage, mapProductCard, mapVariant, taxonomyParams,
  STORE_SORT_PARAMS, PRODUCT_SORT_PARAMS, pgEscape, ilikePattern, firstImage,
} from './helpers';
import {
  productSearchQuerySchema, compareQuerySchema,
} from '../contracts/requests';
import type {
  ProductCard, ProductDetail, ProductFacets, ProductReviewDto,
} from '../contracts/api-models';
import { CATEGORIES } from '../contracts/taxonomy';
import { DEFAULT_PRODUCT_SORT } from './helpers';

export const marketplaceRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

const PRODUCT_LIST_FIELDS = [
  'id', 'slug', 'store_id', 'title', 'subtitle', 'category_id', 'subcategory_id',
  'fulfillment_type', 'price_cents', 'compare_at_price_cents', 'images',
  'rating_avg', 'rating_count', 'sales_count', 'stock_qty', 'track_inventory',
  'is_featured',
].join(',');

interface StoreLiteRow { id: string; slug: string; name: string }

/** Resolve the set of store stubs referenced by product rows in one query. */
async function loadStoreLite(
  c: Parameters<typeof reader>[0],
  storeIds: string[],
): Promise<Map<string, StoreLiteRow>> {
  const map = new Map<string, StoreLiteRow>();
  if (storeIds.length === 0) return map;
  const { data } = await reader(c).select<StoreLiteRow[]>('stores', {
    params: {
      id: `in.(${storeIds.join(',')})`,
      select: 'id,slug,name',
      limit: String(storeIds.length),
    },
  });
  for (const s of data ?? []) map.set(s.id, s);
  return map;
}

/* ------------------------------------------------------------------ */
/* GET /marketplace/home                                               */
/* ------------------------------------------------------------------ */
marketplaceRoutes.get('/home', async (c) => {
  const db = reader(c);
  const active = { status: 'eq.active' } as Record<string, string>;

  const [trending, bestSelling, newArrivals, featuredStores] = await Promise.all([
    db.select<Record<string, never>[]>('products', {
      params: {
        ...active, select: PRODUCT_LIST_FIELDS,
        order: 'is_featured.desc,rating_avg.desc,sales_count.desc', limit: '12',
      },
    }),
    db.select<Record<string, never>[]>('products', {
      params: {
        ...active, select: PRODUCT_LIST_FIELDS,
        order: 'sales_count.desc', limit: '12',
      },
    }),
    db.select<Record<string, never>[]>('products', {
      params: { ...active, select: PRODUCT_LIST_FIELDS, order: 'created_at.desc', limit: '12' },
    }),
    db.select<Record<string, never>[]>('stores', {
      params: {
        status: 'eq.active', is_featured: 'eq.true', select: '*',
        order: 'sales_count.desc', limit: '8',
      },
    }),
  ]);

  const allRows = [
    ...(trending.data ?? []), ...(bestSelling.data ?? []), ...(newArrivals.data ?? []),
  ] as unknown as Record<string, unknown>[];
  const storeIds = [...new Set(allRows.map((r) => r.store_id as string))];
  const stores = await loadStoreLite(c, storeIds);

  const map = (rows: unknown[] | null): ProductCard[] =>
    (rows ?? []).map((r) => {
      const row = r as Record<string, never>;
      return mapProductCard(row as never, stores.get((row as unknown as { store_id: string }).store_id));
    });

  const storeCards = (featuredStores.data ?? []).map((s) => {
    const row = s as unknown as import('./helpers').StoreRow & Record<string, never>;
    return {
      id: row.id, slug: row.slug, name: row.name, tagline: row.tagline,
      categoryId: row.category_id, subcategoryId: row.subcategory_id,
      logoUrl: row.logo_url, coverUrl: row.cover_url,
      ratingAvg: row.rating_avg, ratingCount: row.rating_count,
      followerCount: row.follower_count, productCount: row.product_count,
      salesCount: row.sales_count, isFeatured: row.is_featured ?? false,
      previewProducts: [],
    };
  });

  return ok(c, {
    rails: {
      trending: map(trending.data),
      bestSelling: map(bestSelling.data),
      newArrivals: map(newArrivals.data),
    },
    featuredStores: storeCards,
    categories: CATEGORIES.map((cat) => ({
      slug: cat.slug, name: cat.name, subcategories: cat.subcategories,
    })),
  });
});

/* ------------------------------------------------------------------ */
/* GET /marketplace/products                                           */
/* ------------------------------------------------------------------ */
marketplaceRoutes.get('/products', async (c) => {
  const q = getQuery(c, productSearchQuerySchema);
  const page = getQuery(c, paginationQuery);

  const params: Record<string, string> = {
    status: 'eq.active',
    select: PRODUCT_LIST_FIELDS,
    order: PRODUCT_SORT_PARAMS[q.sort] ?? DEFAULT_PRODUCT_SORT,
    ...taxonomyParams(q.category, q.subcategory),
  };

  if (q.q) {
    const safe = pgEscape(q.q);
    params['or'] = `(title.ilike.${ilikePattern(safe)},brand.ilike.${ilikePattern(safe)},search_vector.fts.english.${safe})`;
  }
  if (q.listingType) params['fulfillment_type'] = `eq.${q.listingType}`;
  if (q.minPrice !== undefined) params['price_cents'] = `gte.${Math.round(q.minPrice * 100)}`;
  if (q.maxPrice !== undefined) {
    const price = `lte.${Math.round(q.maxPrice * 100)}`;
    params['price_cents'] = params['price_cents']
      ? `${params['price_cents']},${price}` : price;
  }
  if (q.minRating !== undefined) params['rating_avg'] = `gte.${q.minRating}`;
  if (q.inStock === true) {
    // Top-level `and` param ANDs together with any `or` search filter above.
    params['and'] = '(track_inventory.eq.false,stock_qty.gt.0)';
  }

  // Store filter: by id directly, or resolve slug first.
  if (q.storeSlug) {
    const { data } = await reader(c).select<{ id: string }[]>('stores', {
      params: { slug: `eq.${q.storeSlug}`, select: 'id', limit: '1' },
    });
    const first = data?.[0];
    if (!first) return okPage<ProductCard>(c, [], null, 0);
    params['store_id'] = `eq.${first.id}`;
  } else if (q.storeId) {
    params['store_id'] = `eq.${q.storeId}`;
  }

  const db = reader(c);
  const { data, total } = await db.select<Record<string, never>[]>('products', {
    params: { ...params, limit: String(page.limit), offset: String(page.offset) },
    count: true,
  });

  const storeIds = [...new Set((data ?? []).map((r) => (r as unknown as { store_id: string }).store_id))];
  const stores = await loadStoreLite(c, storeIds);
  const items = (data ?? []).map((r) =>
    mapProductCard(r as never, stores.get((r as unknown as { store_id: string }).store_id)));

  // Facets over the same filtered set (bounded fetch; upgrade path: SQL RPC).
  const facetRows = await db.select<{
    category_id: string; fulfillment_type: string; price_cents: number;
  }[]>('products', {
    params: {
      ...params, select: 'category_id,fulfillment_type,price_cents',
      order: undefined as unknown as string, limit: '1000',
    },
  });
  const facets = computeFacets(facetRows.data ?? []);

  const p = toPage(items, total, page.limit, page.offset);
  return ok(c, { ...p, facets });
});

function computeFacets(rows: Array<{ category_id: string; fulfillment_type: string; price_cents: number }>): ProductFacets {
  const categories = new Map<string, number>();
  const types = new Map<string, number>();
  const buckets = [
    { label: 'Under $25', min: 0, max: 2500, count: 0 },
    { label: '$25 to $50', min: 2500, max: 5000, count: 0 },
    { label: '$50 to $100', min: 5000, max: 10000, count: 0 },
    { label: '$100 to $250', min: 10000, max: 25000, count: 0 },
    { label: '$250 & above', min: 25000, max: Infinity, count: 0 },
  ];
  for (const r of rows) {
    categories.set(r.category_id, (categories.get(r.category_id) ?? 0) + 1);
    types.set(r.fulfillment_type, (types.get(r.fulfillment_type) ?? 0) + 1);
    for (const b of buckets) {
      if (r.price_cents >= b.min && r.price_cents < b.max) { b.count += 1; break; }
    }
  }
  return {
    categories: [...categories.entries()].map(([id, count]) => ({ id, count })),
    listingTypes: [...types.entries()].map(([id, count]) => ({
      id: id as ProductFacets['listingTypes'][number]['id'], count,
    })),
    priceBuckets: buckets.map(({ label, count }) => ({ label, count })),
  };
}

/* ------------------------------------------------------------------ */
/* GET /marketplace/products/:slug — PDP                               */
/* ------------------------------------------------------------------ */
marketplaceRoutes.get('/products/:slug', async (c) => {
  const slug = c.req.param('slug');
  const db = reader(c);

  const { data: productRows } = await db.select<Record<string, never>[]>('products', {
    params: { slug: `eq.${slug}`, status: 'eq.active', select: '*', limit: '1' },
  });
  const product = productRows?.[0] as
    | (Record<string, unknown> & { id: string; store_id: string; fulfillment_type: string;
        track_inventory: boolean | null; stock_qty: number | null })
    | undefined;
  if (!product) throw notFound(`Product "${slug}" not found`);

  const [{ data: storeRows }, { data: variantRows }] = await Promise.all([
    db.select<StoreLiteRow[]>('stores', {
      params: { id: `eq.${product.store_id}`, select: 'id,slug,name', limit: '1' },
    }),
    db.select<Record<string, never>[]>('product_variants', {
      params: {
        product_id: `eq.${product.id}`, select: '*',
        order: 'is_default.desc,created_at.asc', limit: '100',
      },
    }),
  ]);
  const store = storeRows?.[0];

  // Related: same-store top sellers + same-category best sellers ("You may also like").
  const { data: sameStore } = await db.select<Record<string, never>[]>('products', {
    params: {
      status: 'eq.active', store_id: `eq.${product.store_id}`,
      id: `neq.${product.id}`, select: PRODUCT_LIST_FIELDS,
      order: 'sales_count.desc', limit: '4',
    },
  });
  const { data: sameCategory } = await db.select<Record<string, never>[]>('products', {
    params: {
      status: 'eq.active', category_id: `eq.${String(product.category_id)}`,
      id: `neq.${product.id}`, store_id: `neq.${product.store_id}`,
      select: PRODUCT_LIST_FIELDS,
      order: 'sales_count.desc', limit: '4',
    },
  });
  const relatedIds = new Set<string>();
  const related: ProductCard[] = [];
  const storeMap = await loadStoreLite(c, [
    ...new Set([
      ...((sameStore ?? []) as unknown as { store_id: string }[]).map((r) => r.store_id),
      ...((sameCategory ?? []) as unknown as { store_id: string }[]).map((r) => r.store_id),
    ]),
  ]);
  for (const row of [...(sameStore ?? []), ...(sameCategory ?? [])]) {
    const id = (row as unknown as { id: string }).id;
    if (relatedIds.has(id)) continue;
    relatedIds.add(id);
    related.push(mapProductCard(row as never, storeMap.get((row as unknown as { store_id: string }).store_id)));
    if (related.length >= 8) break;
  }

  const variantList = (variantRows ?? []).map((v) => mapVariant(v as never));
  const hasVariants = variantList.length > 0;
  const inStock = product.track_inventory === false
    ? true
    : hasVariants
      ? variantList.some((v) => v.stockQty > 0)
      : (product.stock_qty ?? 1) > 0;

  const row = product as unknown as {
    id: string; slug: string; store_id: string; title: string; subtitle: string | null;
    category_id: string; subcategory_id: string | null; fulfillment_type: string;
    price_cents: number; compare_at_price_cents: number | null; images: string[] | null;
    rating_avg: number; rating_count: number; sales_count: number; stock_qty: number | null;
    is_featured: boolean | null; description: string | null; brand: string | null;
    sku: string | null; specs: Record<string, unknown> | null;
    wholesale_tiers: Array<{ min_qty: number; unit_price_cents: number }> | null;
    service_duration_mins: number | null;
  };
  const detail: ProductDetail = {
    ...mapProductCard(row as never, store),
    description: row.description,
    brand: row.brand,
    sku: row.sku,
    images: row.images ?? [],
    tags: [],
    specs: row.specs,
    wholesaleTiers: (row.wholesale_tiers ?? []).map((raw) => {
      // Seed data uses camelCase keys; accept snake_case defensively.
      const t = raw as Record<string, number>;
      return {
        minQty: t.minQty ?? t.min_qty ?? 0,
        unitPriceCents: t.unitPriceCents ?? t.unit_price_cents ?? 0,
      };
    }),
    trackInventory: product.track_inventory !== false,
    serviceDurationMins: row.service_duration_mins,
    currency: 'USD',
    variants: variantList,
    related,
    inStock,
  };
  return ok(c, detail);
});

/* ------------------------------------------------------------------ */
/* GET /marketplace/compare                                            */
/* ------------------------------------------------------------------ */
marketplaceRoutes.get('/compare', async (c) => {
  const { slugs } = getQuery(c, compareQuerySchema);
  const { data } = await reader(c).select<Record<string, never>[]>('products', {
    params: {
      slug: `in.(${slugs.join(',')})`, status: 'eq.active', select: '*',
      order: 'created_at.desc', limit: '8',
    },
  });
  const rows = data ?? [];
  const storeMap = await loadStoreLite(c, [
    ...new Set(rows.map((r) => (r as unknown as { store_id: string }).store_id)),
  ]);
  const items = rows.map((r) => {
    const row = r as unknown as {
      id: string; slug: string; store_id: string; title: string; subtitle: string | null;
      category_id: string; subcategory_id: string | null; fulfillment_type: string;
      price_cents: number; compare_at_price_cents: number | null; images: string[] | null;
      rating_avg: number; rating_count: number; sales_count: number; stock_qty: number | null;
      is_featured: boolean | null; description: string | null; brand: string | null;
      specs: Record<string, unknown> | null; sku: string | null; wholesale_tiers: unknown;
    };
    return {
      ...mapProductCard(row as never, storeMap.get(row.store_id)),
      description: row.description,
      brand: row.brand,
      sku: row.sku,
      image: firstImage(row.images),
      specs: row.specs ?? {},
      inStock: row.stock_qty === null || (row.stock_qty ?? 0) > 0,
    };
  });
  return ok(c, { items, comparedAt: new Date().toISOString() });
});

/* ------------------------------------------------------------------ */
/* GET /marketplace/categories                                         */
/* ------------------------------------------------------------------ */
marketplaceRoutes.get('/categories', (c) => {
  return ok(c, {
    categories: CATEGORIES.map((cat) => ({
      slug: cat.slug, name: cat.name, subcategories: cat.subcategories,
    })),
  });
});
