/**
 * Stores Directory + public store profile endpoints.
 *   GET    /stores                 — directory (search, filters, sorts, pagination)
 *   GET    /stores/:slug           — store profile
 *   GET    /stores/:slug/products  — storefront catalog (paginated + filters)
 *   GET    /stores/:slug/reviews   — store-level reviews
 *   POST   /stores/:slug/reviews   — write a store review (auth)
 *   POST   /stores/:slug/follow    — follow store (auth)
 *   DELETE /stores/:slug/follow    — unfollow store (auth)
 */
import { Hono } from 'hono';
import type { Env, Variables } from '../types';
import { ok, okPage, badRequest, conflict, unprocessable, HttpError } from '../lib/http';
import { paginationQuery } from '../lib/pagination';
import {
  getQuery, getBody, reader, writer, toPage, mapProductCard, fetchStoreBySlug,
  fetchPreviewProducts, STORE_SORT_PARAMS, PRODUCT_SORT_PARAMS, taxonomyParams,
  pgEscape, ilikePattern, DEFAULT_STORE_SORT, DEFAULT_PRODUCT_SORT,
} from './helpers';
import { storeSearchQuerySchema, createReviewSchema, productSearchQuerySchema } from '../contracts/requests';
import type { StoreCard, StoreDetail, StoreReviewDto, ProductCard } from '../contracts/api-models';
import { requireAuth } from '../lib/auth';

export const storesRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

/* ------------------------------------------------------------------ */
/* GET /stores — directory                                             */
/* ------------------------------------------------------------------ */
storesRoutes.get('/', async (c) => {
  const q = getQuery(c, storeSearchQuerySchema);
  const page = getQuery(c, paginationQuery);

  const params: Record<string, string> = {
    status: 'eq.active',
    select: '*',
    order: STORE_SORT_PARAMS[q.sort] ?? DEFAULT_STORE_SORT,
    ...taxonomyParams(q.category, q.subcategory),
  };
  if (q.q) {
    const safe = pgEscape(q.q);
    params['or'] = `(name.ilike.${ilikePattern(safe)},tagline.ilike.${ilikePattern(safe)},description.ilike.${ilikePattern(safe)},search_vector.fts.english.${safe})`;
  }
  if (q.minRating !== undefined) params['rating_avg'] = `gte.${q.minRating}`;
  if (q.featured !== undefined) params['is_featured'] = `eq.${q.featured}`;

  const { data, total } = await reader(c).select<Record<string, never>[]>('stores', {
    params: { ...params, limit: String(page.limit), offset: String(page.offset) },
    count: true,
  });
  const rows = data ?? [];

  const storeIds = rows.map((r) => (r as unknown as { id: string }).id);
  const previews = await fetchPreviewProducts(c, storeIds);

  // Follow state for the caller, if authenticated.
  let followedIds = new Set<string>();
  if (c.var.user && storeIds.length > 0) {
    const { data: follows } = await writer(c).select<{ store_id: string }[]>('store_follows', {
      params: {
        user_id: `eq.${c.var.user.id}`,
        store_id: `in.(${storeIds.join(',')})`,
        select: 'store_id',
        limit: String(storeIds.length),
      },
    });
    followedIds = new Set((follows ?? []).map((f) => f.store_id));
  }

  const items: StoreCard[] = rows.map((r) => {
    const row = r as unknown as import('./helpers').StoreRow;
    const card: StoreCard = {
      id: row.id, slug: row.slug, name: row.name, tagline: row.tagline,
      categoryId: row.category_id, subcategoryId: row.subcategory_id,
      logoUrl: row.logo_url, coverUrl: row.cover_url,
      ratingAvg: row.rating_avg, ratingCount: row.rating_count,
      followerCount: row.follower_count, productCount: row.product_count,
      salesCount: row.sales_count, isFeatured: row.is_featured ?? false,
      previewProducts: previews.get(row.id) ?? [],
      isFollowing: undefined,
    };
    if (c.var.user) card.isFollowing = followedIds.has(row.id);
    return card;
  });

  const p = toPage(items, total, page.limit, page.offset);
  return ok(c, p);
});

/* ------------------------------------------------------------------ */
/* GET /stores/:slug — public profile                                  */
/* ------------------------------------------------------------------ */
storesRoutes.get('/:slug', async (c) => {
  const row = await fetchStoreBySlug(c, c.req.param('slug'));
  const previews = await fetchPreviewProducts(c, [row.id]);

  let isFollowing: boolean | undefined;
  if (c.var.user) {
    const { data } = await writer(c).select<{ store_id: string }[]>('store_follows', {
      params: { user_id: `eq.${c.var.user.id}`, store_id: `eq.${row.id}`, select: 'store_id', limit: '1' },
    });
    isFollowing = (data?.length ?? 0) > 0;
  }

  const detail: StoreDetail = {
    id: row.id, slug: row.slug, name: row.name, tagline: row.tagline,
    categoryId: row.category_id, subcategoryId: row.subcategory_id,
    logoUrl: row.logo_url, coverUrl: row.cover_url,
    ratingAvg: row.rating_avg, ratingCount: row.rating_count,
    followerCount: row.follower_count, productCount: row.product_count,
    salesCount: row.sales_count, isFeatured: row.is_featured ?? false,
    description: row.description, currency: row.currency,
    seoTitle: row.seo_title, seoDescription: row.seo_description,
    ogImageUrl: row.og_image_url, createdAt: row.created_at,
    previewProducts: previews.get(row.id) ?? [],
    ...(isFollowing !== undefined ? { isFollowing } : {}),
  };
  return ok(c, detail);
});

/* ------------------------------------------------------------------ */
/* GET /stores/:slug/products — storefront catalog                     */
/* ------------------------------------------------------------------ */
storesRoutes.get('/:slug/products', async (c) => {
  const store = await fetchStoreBySlug(c, c.req.param('slug'));
  const q = getQuery(c, productSearchQuerySchema);
  const page = getQuery(c, paginationQuery);

  const params: Record<string, string> = {
    status: 'eq.active',
    store_id: `eq.${store.id}`,
    select: 'id,slug,store_id,title,subtitle,category_id,subcategory_id,fulfillment_type,price_cents,compare_at_price_cents,images,rating_avg,rating_count,sales_count,stock_qty,track_inventory,is_featured',
    order: PRODUCT_SORT_PARAMS[q.sort] ?? DEFAULT_PRODUCT_SORT,
    ...taxonomyParams(q.category, q.subcategory),
  };
  if (q.q) {
    const safe = pgEscape(q.q);
    params['or'] = `(title.ilike.${ilikePattern(safe)},search_vector.fts.english.${safe})`;
  }
  if (q.listingType) params['fulfillment_type'] = `eq.${q.listingType}`;
  if (q.minRating !== undefined) params['rating_avg'] = `gte.${q.minRating}`;

  const { data, total } = await reader(c).select<Record<string, never>[]>('products', {
    params: { ...params, limit: String(page.limit), offset: String(page.offset) },
    count: true,
  });
  const items: ProductCard[] = (data ?? []).map((r) => mapProductCard(r as never, {
    slug: store.slug, name: store.name,
  }));
  return ok(c, toPage(items, total, page.limit, page.offset));
});

/* ------------------------------------------------------------------ */
/* Store reviews                                                       */
/* ------------------------------------------------------------------ */
storesRoutes.get('/:slug/reviews', async (c) => {
  const store = await fetchStoreBySlug(c, c.req.param('slug'));
  const page = getQuery(c, paginationQuery);

  const { data, total } = await reader(c).select<Record<string, never>[]>('store_reviews', {
    params: {
      store_id: `eq.${store.id}`,
      status: 'eq.published',
      select: '*',
      order: 'created_at.desc',
      limit: String(page.limit),
      offset: String(page.offset),
    },
    count: true,
  });
  const rows = data ?? [];

  // Resolve reviewer display names in one extra query.
  const userIds = [...new Set(rows.map((r) => (r as unknown as { user_id: string }).user_id))];
  const profiles = new Map<string, { full_name: string | null; avatar_url: string | null }>();
  if (userIds.length > 0) {
    const { data: profileRows } = await reader(c).select<{
      id: string; full_name: string | null; avatar_url: string | null;
    }[]>('profiles', {
      params: { id: `in.(${userIds.join(',')})`, select: 'id,full_name,avatar_url', limit: String(userIds.length) },
    });
    for (const p of profileRows ?? []) profiles.set(p.id, p);
  }

  const items: StoreReviewDto[] = rows.map((r) => {
    const row = r as unknown as {
      id: string; store_id: string; user_id: string; rating: number;
      title: string | null; body: string; created_at: string;
    };
    const profile = profiles.get(row.user_id);
    return {
      id: row.id, storeId: row.store_id, userId: row.user_id,
      userName: profile?.full_name ?? null, userAvatar: profile?.avatar_url ?? null,
      rating: row.rating, title: row.title, body: row.body, createdAt: row.created_at,
    };
  });
  return ok(c, toPage(items, total, page.limit, page.offset));
});

storesRoutes.post('/:slug/reviews', requireAuth, async (c) => {
  const store = await fetchStoreBySlug(c, c.req.param('slug'));
  const input = await getBody(c, createReviewSchema);

  // One review per customer per store (unique-ish enforced here; DB constraint may differ).
  const { data: existing } = await writer(c).select<{ id: string }[]>('store_reviews', {
    params: {
      store_id: `eq.${store.id}`, user_id: `eq.${c.var.user!.id}`,
      select: 'id', limit: '1',
    },
  });
  if (existing?.length) {
    throw conflict('You have already reviewed this store');
  }

  const { data: inserted } = await writer(c).insert<{ id: string }[]>('store_reviews', {
    store_id: store.id,
    user_id: c.var.user!.id,
    rating: input.rating,
    title: input.title ?? null,
    body: input.body,
    status: 'published',
  }).catch((err: unknown) => {
    if (err instanceof HttpError) throw unprocessable(err.message, err.details);
    throw err;
  });
  void inserted;

  // Recompute store aggregates (interim JS aggregation; upgrade path: SQL RPC).
  const { data: allRatings } = await writer(c).select<{ rating: number }[]>('store_reviews', {
    params: { store_id: `eq.${store.id}`, status: 'eq.published', select: 'rating', limit: '1000' },
  });
  const ratings = allRatings ?? [];
  if (ratings.length > 0) {
    const avg = ratings.reduce((s, r) => s + r.rating, 0) / ratings.length;
    await writer(c).update('stores', {
      rating_avg: Math.round(avg * 100) / 100,
      rating_count: ratings.length,
    }, { params: { id: `eq.${store.id}` } });
  }
  return ok(c, { id: inserted?.[0]?.id ?? null }, 201);
});

/* ------------------------------------------------------------------ */
/* Follow / unfollow                                                   */
/* ------------------------------------------------------------------ */
storesRoutes.post('/:slug/follow', requireAuth, async (c) => {
  const store = await fetchStoreBySlug(c, c.req.param('slug'));
  const db = writer(c);

  const { data: existing } = await db.select<{ store_id: string }[]>('store_follows', {
    params: {
      user_id: `eq.${c.var.user!.id}`, store_id: `eq.${store.id}`,
      select: 'store_id', limit: '1',
    },
  });
  if (existing?.length) {
    return ok(c, { storeId: store.id, following: true });
  }
  await db.insert('store_follows', {
    user_id: c.var.user!.id, store_id: store.id,
  }).catch((err: unknown) => {
    if (err instanceof HttpError) throw unprocessable(err.message, err.details);
    throw err;
  });
  // Interim read-modify-write of the denormalized counter (race-safe enough at
  // this scale); replaced by `increment_store_followers` SQL RPC once applied.
  const { data: current } = await reader(c).select<{ follower_count: number }[]>('stores', {
    params: { id: `eq.${store.id}`, select: 'follower_count', limit: '1' },
  });
  const next = (current?.[0]?.follower_count ?? 0) + 1;
  await db.update('stores', { follower_count: next }, { params: { id: `eq.${store.id}` } });
  return ok(c, { storeId: store.id, following: true }, 201);
});

storesRoutes.delete('/:slug/follow', requireAuth, async (c) => {
  const store = await fetchStoreBySlug(c, c.req.param('slug'));
  const db = writer(c);
  const { data } = await db.remove<{ store_id: string }[]>('store_follows', {
    params: { user_id: `eq.${c.var.user!.id}`, store_id: `eq.${store.id}`, select: 'store_id' },
  });
  if ((data?.length ?? 0) > 0) {
    const { data: current } = await reader(c).select<{ follower_count: number }[]>('stores', {
      params: { id: `eq.${store.id}`, select: 'follower_count', limit: '1' },
    });
    const next = Math.max(0, (current?.[0]?.follower_count ?? 1) - 1);
    await db.update('stores', { follower_count: next }, { params: { id: `eq.${store.id}` } });
  }
  return ok(c, { storeId: store.id, following: false });
});
