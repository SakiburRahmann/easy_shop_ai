import { Hono } from 'hono';
import type { Context } from 'hono';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { StoresDirectoryQuerySchema } from '@easyshop/shared';
import { withEdgeCache } from '../lib/edge-cache.js';
import { ApiError, jsonOk, parseJsonBody, parseQuery } from '../lib/errors.js';
import { mapProductRow, mapStoreRow, mapWebsiteRow } from '../lib/mappers.js';
import { capMetadata, isValidUuid } from '../lib/security.js';
import { sanitizeIlikeSearchTerm } from '../lib/search-query.js';
import { buildPaginatedMeta, createAdminClient, getPaginationRange } from '../lib/supabase.js';
import { embedQuery, inMemoryPaginate, vectorToText } from '../lib/semantic.js';
import { analyticsTrackLimiter, orderLookupLimiter } from '../middleware/limiters.js';
import { decodeSellerKeysetCursor, type SellerKeysetCursor } from './seller.js';
import type { AppEnv } from '../lib/types.js';

export const storesRoutes = new Hono<AppEnv>();

storesRoutes.get('/stores', async (c) => {
  return withEdgeCache(c, async () => {
  const q = parseQuery(c, StoresDirectoryQuerySchema as never) as {
    q?: string;
    categoryId?: string;
    subcategoryId?: string;
    minRating?: number;
    sort: 'featured' | 'top_rated' | 'most_followed' | 'best_selling' | 'newest';
    page: number;
    limit: number;
  };

  const admin = createAdminClient(c.env);
  let query = admin.from('stores').select('*', { count: 'exact' }).eq('status', 'active');

  if (q.categoryId) query = query.eq('category_id', q.categoryId);
  if (q.subcategoryId) query = query.eq('subcategory_id', q.subcategoryId);
  if (q.minRating !== undefined) query = query.gte('rating_avg', q.minRating);

  const safeTerm = sanitizeIlikeSearchTerm(q.q);
  if (safeTerm) {
    const { data: prodMatches } = await admin
      .from('products')
      .select('store_id')
      .eq('status', 'active')
      .or(`title.ilike.%${safeTerm}%,brand.ilike.%${safeTerm}%`)
      .limit(100);
    const storeIds = [...new Set((prodMatches ?? []).map((p) => String(p.store_id)))];
    if (storeIds.length > 0) {
      query = query.or(
        `name.ilike.%${safeTerm}%,tagline.ilike.%${safeTerm}%,description.ilike.%${safeTerm}%,id.in.(${storeIds.join(',')})`
      );
    } else {
      query = query.or(`name.ilike.%${safeTerm}%,tagline.ilike.%${safeTerm}%,description.ilike.%${safeTerm}%`);
    }
  }

  switch (q.sort) {
    case 'top_rated':
      query = query.order('rating_avg', { ascending: false }).order('rating_count', { ascending: false });
      break;
    case 'most_followed':
      query = query.order('follower_count', { ascending: false }).order('rating_avg', { ascending: false });
      break;
    case 'best_selling':
      query = query.order('sales_count', { ascending: false }).order('rating_avg', { ascending: false });
      break;
    case 'newest':
      query = query.order('created_at', { ascending: false });
      break;
    default:
      query = query.order('is_featured', { ascending: false }).order('rating_avg', { ascending: false });
  }

  const { from, to } = getPaginationRange(q.page, q.limit);
  const { data, error, count } = await query.range(from, to);
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  // Same zero-hit semantic fallback as /products: a query like "stores selling
  // knitwear" matches no store name/tagline with ilike, but pgvector finds the
  // relevant active stores. Degrades to the empty result on any failure.
  if ((count ?? 0) === 0 && safeTerm) {
    const semantic = await semanticStoreSearch(c, admin, q);
    if (semantic) {
      c.header('Cache-Control', 'public, max-age=20, stale-while-revalidate=40');
      return semantic;
    }
  }

  const storesList = data ?? [];
  const stores = await attachStorePreviews(admin, storesList);

  c.header('Cache-Control', 'public, max-age=20, stale-while-revalidate=40');
  return jsonOk(c, stores, 200, buildPaginatedMeta(q.page, q.limit, count ?? stores.length));
  });
});

/** Top preview products per store, shared by the full-text and semantic paths. */
async function attachStorePreviews(
  admin: SupabaseClient,
  storesList: Record<string, unknown>[]
): Promise<Array<Record<string, unknown> & { previewProducts: unknown[] }>> {
  const ids = storesList.map((s) => String(s.id));
  const previewMap = new Map<
    string,
    Array<{ id: string; slug: string; title: string; image: string | null; priceCents: number }>
  >();

  if (ids.length > 0) {
    const { data: prodRows } = await admin
      .from('products')
      .select('id, store_id, slug, title, images, price_cents')
      .in('store_id', ids)
      .eq('status', 'active')
      .order('sales_count', { ascending: false })
      .limit(80);

    for (const p of prodRows ?? []) {
      const sid = String(p.store_id);
      const arr = previewMap.get(sid) ?? [];
      if (arr.length < 4) {
        const imgs = Array.isArray(p.images) ? (p.images as string[]) : [];
        arr.push({
          id: String(p.id),
          slug: String(p.slug),
          title: String(p.title),
          image: imgs[0] ?? null,
          priceCents: Number(p.price_cents ?? 0),
        });
        previewMap.set(sid, arr);
      }
    }
  }

  return storesList.map((r) => ({
    ...mapStoreRow(r),
    previewProducts: previewMap.get(String(r.id)) ?? [],
  }));
}

type StoreSort = 'featured' | 'top_rated' | 'most_followed' | 'best_selling' | 'newest';

async function semanticStoreSearch(
  c: Context<AppEnv>,
  admin: SupabaseClient,
  q: {
    q?: string;
    categoryId?: string;
    subcategoryId?: string;
    minRating?: number;
    sort: StoreSort;
    page: number;
    limit: number;
  }
): Promise<Response | null> {
  if (!q.q) return null;
  const embedding = await embedQuery(q.q, c.env);
  if (!embedding) return null;

  const { data: matches, error } = await admin.rpc('match_stores_semantic', {
    query_embedding: vectorToText(embedding),
    match_limit: 24,
    p_category_id: q.categoryId ?? null,
    p_subcategory_id: q.subcategoryId ?? null,
  });
  if (error || !Array.isArray(matches) || matches.length === 0) return null;

  const ranked = matches as Array<{ id: string }>;
  const { data: rows, error: rowsError } = await admin
    .from('stores')
    .select('*')
    .eq('status', 'active')
    .in('id', ranked.map((m) => String(m.id)));
  if (rowsError) return null;

  const num = (v: unknown) => Number(v ?? 0);
  const byId = new Map((rows ?? []).map((row) => [String(row.id), row as Record<string, unknown>]));
  let ordered = ranked.flatMap((m) => {
    const row = byId.get(String(m.id));
    if (!row) return [];
    if (q.minRating !== undefined && num(row.rating_avg) < q.minRating) return [];
    return [row];
  });

  if (q.sort !== 'featured') {
    // `featured` keeps the pgvector similarity order; the other sorts mirror
    // the SQL ordering used by the full-text path.
    ordered = [...ordered].sort((a, b) => {
      switch (q.sort) {
        case 'top_rated':
          return num(b.rating_avg) - num(a.rating_avg) || num(b.rating_count) - num(a.rating_count);
        case 'most_followed':
          return num(b.follower_count) - num(a.follower_count) || num(b.rating_avg) - num(a.rating_avg);
        case 'best_selling':
          return num(b.sales_count) - num(a.sales_count) || num(b.rating_avg) - num(a.rating_avg);
        case 'newest':
          return String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''));
        default:
          return 0;
      }
    });
  }

  const paged = inMemoryPaginate(ordered, q.page, q.limit);
  if (paged.total === 0) return null;
  const stores = await attachStorePreviews(admin, paged.rows);
  return jsonOk(c, stores, 200, {
    ...buildPaginatedMeta(q.page, q.limit, paged.total),
    semantic: true,
  });
}

storesRoutes.get('/stores/:slug', async (c) => {
  return withEdgeCache(c, async () => {
  const slug = c.req.param('slug');
  const admin = createAdminClient(c.env);

  const { data: storeRow, error } = await admin
    .from('stores')
    .select('*')
    .eq('slug', slug)
    .eq('status', 'active')
    .maybeSingle();

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!storeRow) throw new ApiError(404, 'STORE_NOT_FOUND', 'Storefront not found');

  const storeId = String(storeRow.id);
  const [websiteRes, collectionsRes, productsRes, reviewsRes, aiRes, contentsRes, postsProbeRes] = await Promise.all([
    admin.from('store_websites').select('*').eq('store_id', storeId).maybeSingle(),
    admin.from('collections').select('*').eq('store_id', storeId).eq('is_published', true).order('sort_order'),
    admin
      .from('products')
      .select('*, product_variants(*)')
      .eq('store_id', storeId)
      .eq('status', 'active')
      .order('is_featured', { ascending: false })
      .order('sales_count', { ascending: false })
      .limit(100),
    admin
      .from('store_reviews')
      .select('*, profiles(full_name, avatar_url)')
      .eq('store_id', storeId)
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .limit(25),
    admin.from('store_ai_configs').select('enabled, persona_name').eq('store_id', storeId).maybeSingle(),
    admin
      .from('store_contents')
      .select('*')
      .eq('store_id', storeId)
      .eq('is_published', true)
      .in('kind', ['announcement', 'policy', 'page'])
      .order('created_at', { ascending: false })
      .limit(30),
    // Blog presence probe (migration 2026): one id column, limit 1 — the
    // payload flag that decides whether a Blog nav affordance exists at all.
    // No published post = NO blog link anywhere (honesty rule: the platform
    // never fabricates a content page).
    admin
      .from('store_posts')
      .select('id')
      .eq('store_id', storeId)
      .eq('status', 'published')
      .not('published_at', 'is', null)
      .limit(1),
  ]);

  const website = websiteRes.data ? mapWebsiteRow(websiteRes.data) : null;
  const hasBlog = (postsProbeRes.data ?? []).length > 0;

  c.header('Cache-Control', 'public, max-age=15, stale-while-revalidate=30');
  return jsonOk(c, {
    store: { ...mapStoreRow(storeRow), hasBlog },
    website: website
      ? {
          id: website.id,
          storeId: website.storeId,
          templateId: website.templateId,
          ast: website.publishedAst ?? website.draftAst,
          publishedAt: website.publishedAt,
        }
      : null,
    collections: collectionsRes.data ?? [],
    products: (productsRes.data ?? []).map((p) => mapProductRow(p, { store: storeRow })),
    reviews: (reviewsRes.data ?? []).map((r) => {
      const prof = r.profiles as Record<string, unknown> | null;
      return {
        id: r.id,
        rating: r.rating,
        title: r.title,
        body: r.body,
        authorName: prof?.full_name || 'Customer',
        createdAt: r.created_at,
      };
    }),
    contents: contentsRes.data ?? [],
    aiChat: {
      enabled: aiRes.data ? Boolean(aiRes.data.enabled) : true,
      personaName: aiRes.data?.persona_name ?? `${storeRow.name} Concierge`,
    },
  });
  });
});

/**
 * Blog/news posts (migration 2026): the 09:28Z directive's last core-page
 * class. The public feed orders by published_at DESC (what a blog reader
 * expects — the seller dashboard list orders by created_at), with the SAME
 * strict keyset discipline as the seller trio: the cursor is validated
 * (ISO-8601 + UUID, decodeSellerKeysetCursor) before it is interpolated into
 * a Postgrest or= string, and forged values degrade to page 1.
 */
function publishedPostsKeysetFilter(cursor: SellerKeysetCursor): string {
  return `published_at.lt.${cursor.createdAt},and(published_at.eq.${cursor.createdAt},id.lt.${cursor.id})`;
}

function parsePublicPostsLimit(c: { req: { query: (name: string) => string | undefined } }): number {
  const raw = Number(c.req.query('limit') ?? '');
  return Number.isFinite(raw) && raw > 0 ? Math.min(Math.floor(raw), 100) : 12;
}

const POST_SITEMAP_MAX = 200;

storesRoutes.get('/stores/posts/sitemap', async (c) => {
  // Sitemap enrichment source (functions/sitemap.xml.ts): published posts
  // across active stores, newest-published first, hard-capped so the global
  // sitemap stays bounded no matter how many stores blog. Draft-only stores
  // contribute nothing (the honesty rule: no published post, no blog URL).
  const rawLimit = Number(c.req.query('limit') ?? '');
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), POST_SITEMAP_MAX) : POST_SITEMAP_MAX;
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('store_posts')
    .select('slug, published_at, stores(slug, status)')
    .eq('status', 'published')
    .not('published_at', 'is', null)
    .eq('stores.status', 'active')
    .order('published_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  const items = (data ?? []).flatMap((row) => {
    const store = row.stores as { slug?: string | null } | null;
    const storeSlug = typeof store?.slug === 'string' ? store.slug : '';
    const postSlug = typeof row.slug === 'string' ? row.slug : '';
    if (!storeSlug || !postSlug) return [];
    return [{ storeSlug, postSlug, updatedAt: row.published_at ?? null }];
  });
  return jsonOk(c, items, 200, { limit, hasMore: false, nextCursor: null });
});

storesRoutes.get('/stores/:slug/posts', async (c) => {
  return withEdgeCache(c, async () => {
    const slug = c.req.param('slug');
    const admin = createAdminClient(c.env);

    const { data: storeRow, error: storeError } = await admin
      .from('stores')
      .select('id')
      .eq('slug', slug)
      .eq('status', 'active')
      .maybeSingle();
    if (storeError) throw new ApiError(500, 'DB_ERROR', storeError.message);
    if (!storeRow) throw new ApiError(404, 'STORE_NOT_FOUND', 'Storefront not found');

    const limit = parsePublicPostsLimit(c);
    const cursor = decodeSellerKeysetCursor(c.req.query('cursor'));
    let query = admin
      .from('store_posts')
      .select('id, store_id, slug, title, excerpt, cover_url, status, published_at, created_at, updated_at')
      .eq('store_id', String(storeRow.id))
      .eq('status', 'published')
      .not('published_at', 'is', null)
      .order('published_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit + 1);
    if (cursor) {
      query = query.or(publishedPostsKeysetFilter(cursor));
    }
    const { data, error } = await query;
    if (error) throw new ApiError(500, 'DB_ERROR', error.message);

    const rows = data ?? [];
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items[items.length - 1];
    const meta = {
      limit,
      hasMore,
      nextCursor: hasMore && last ? btoa(JSON.stringify({ createdAt: last.published_at ?? '', id: last.id })) : null,
    };
    c.header('Cache-Control', 'public, max-age=15, stale-while-revalidate=30');
    return jsonOk(c, items, 200, meta);
  });
});

storesRoutes.get('/stores/:slug/posts/:postSlug', async (c) => {
  return withEdgeCache(c, async () => {
    const slug = c.req.param('slug');
    const postSlug = c.req.param('postSlug');
    const admin = createAdminClient(c.env);

    const { data: storeRow, error: storeError } = await admin
      .from('stores')
      .select('id')
      .eq('slug', slug)
      .eq('status', 'active')
      .maybeSingle();
    if (storeError) throw new ApiError(500, 'DB_ERROR', storeError.message);
    if (!storeRow) throw new ApiError(404, 'STORE_NOT_FOUND', 'Storefront not found');

    // Drafts are seller-private: an exact published+stamped row or a 404 the
    // Pages Function turns into noindex (the 2026-12-09 zombie-URL rule).
    const { data: postRow, error } = await admin
      .from('store_posts')
      .select('id, store_id, slug, title, excerpt, body, cover_url, status, published_at, created_at, updated_at')
      .eq('store_id', String(storeRow.id))
      .eq('slug', postSlug)
      .eq('status', 'published')
      .not('published_at', 'is', null)
      .maybeSingle();
    if (error) throw new ApiError(500, 'DB_ERROR', error.message);
    if (!postRow) throw new ApiError(404, 'POST_NOT_FOUND', 'Post not found');

    c.header('Cache-Control', 'public, max-age=15, stale-while-revalidate=30');
    return jsonOk(c, postRow);
  });
});

storesRoutes.post('/analytics/events', analyticsTrackLimiter.middleware, async (c) => {
  let body: Record<string, unknown>;
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'Invalid JSON');
  }
  const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
  const eventType = typeof body.eventType === 'string' ? body.eventType : 'page_view';
  const sessionId = typeof body.sessionId === 'string' && body.sessionId ? body.sessionId : c.get('guestToken') || c.get('userId') || 'anon';
  if (!isValidUuid(storeId)) throw new ApiError(400, 'VALIDATION_ERROR', 'Valid storeId UUID is required');

  const productId = typeof body.productId === 'string' && body.productId.trim() ? body.productId.trim() : null;
  if (productId && !isValidUuid(productId)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid productId UUID');
  }

  // contact_click (2025): storefront contact taps carry their channel in
  // metadata JSONB ({channel, platform?}) — never a chat_start masquerade.
  const allowed = new Set(['page_view', 'product_view', 'add_to_cart', 'checkout_start', 'purchase', 'chat_start', 'contact_click']);
  if (!allowed.has(eventType)) throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid eventType');

  const admin = createAdminClient(c.env);
  const { data: store, error: storeErr } = await admin
    .from('stores')
    .select('id')
    .eq('id', storeId)
    .eq('status', 'active')
    .maybeSingle();
  if (storeErr) throw new ApiError(500, 'DB_ERROR', storeErr.message);
  if (!store) throw new ApiError(404, 'STORE_NOT_FOUND', 'Store not found');

  if (productId) {
    const { data: prod, error: prodErr } = await admin
      .from('products')
      .select('id')
      .eq('id', productId)
      .eq('store_id', storeId)
      .maybeSingle();
    if (prodErr) throw new ApiError(500, 'DB_ERROR', prodErr.message);
    if (!prod) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found in this store');
  }

  const { error: insertErr } = await admin.from('store_analytics_events').insert({
    store_id: storeId,
    session_id: sessionId.slice(0, 100),
    user_id: c.get('userId'),
    event_type: eventType,
    path: typeof body.path === 'string' ? body.path.slice(0, 300) : '/',
    product_id: productId,
    metadata: capMetadata(body.metadata),
  });
  if (insertErr) throw new ApiError(500, 'DB_ERROR', insertErr.message);

  return jsonOk(c, { recorded: true }, 201);
});

/* ---------------------------------------------------------------------------
 * Shopper order tracking (2026-12-23, maintainer): the 09:28Z directive's
 * customer-accounts line ("order history, saved addresses, wishlist and order
 * tracking") — history/wishlist already exist and the signed-in order detail
 * renders the ARCH-04 timeline, but the STOREFRONT had no lookup at all: a
 * shopper with an order number and the email they paid with (the platform's
 * COD/WhatsApp flow) had no way to check status without signing back in.
 * Modeled on WooCommerce's order-tracking page and Shopify's order status
 * lookup: BOTH the order number and the billing email are required — neither
 * alone yields anything, and any miss returns the SAME constant 404 so the
 * pair cannot be probed one half at a time. The response is deliberately
 * minimal: status + payment state + tracking number + item titles/totals +
 * the status-event timeline. NO shipping address, notes, phone, profile ids,
 * or customer identity ever leave the server (a tracking page does not need
 * them, so it must not leak them).
 *
 * Order numbers are generated by the 2001/2011 atomic-create RPCs with a
 * fixed charset ('ES-YYMMDD-ABCDEF'), so the input is validated against that
 * shape and uppercased before the exact-match query — no wildcard/like
 * surface, no case-sensitivity 404s on honest typos of case.
 * -------------------------------------------------------------------------- */

const ORDER_NUMBER_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/;

const OrderLookupSchema = z.object({
  orderNumber: z.string().transform((v) => v.trim()).pipe(
    z.string().min(1, 'Order number is required').max(64)
  ).refine((v) => ORDER_NUMBER_RE.test(v), 'Invalid order number'),
  email: z.string().trim().toLowerCase().pipe(
    z.string().min(3).max(200).email()
  ),
});

interface OrderStatusEventRow {
  to_status: string;
  note: string;
  created_at: string;
}

interface OrderLookupItemRow {
  title: string;
  variant_title: string | null;
  quantity: number;
  line_total_cents: number;
  fulfillment_type: string;
}

interface OrderLookupRow {
  order_number: string;
  status: string;
  payment_status: string;
  tracking_number: string | null;
  created_at: string;
  total_cents: number;
  order_items: OrderLookupItemRow[];
  order_status_events: OrderStatusEventRow[];
  profiles: { email: string } | { email: string }[];
}

storesRoutes.post('/stores/:slug/orders/lookup', orderLookupLimiter.middleware, async (c) => {
  const slug = c.req.param('slug');
  const body = (await parseJsonBody(c, OrderLookupSchema as never)) as {
    orderNumber: string;
    email: string;
  };
  const admin = createAdminClient(c.env);

  const { data: storeRow, error: storeError } = await admin
    .from('stores')
    .select('id')
    .eq('slug', slug)
    .eq('status', 'active')
    .maybeSingle();
  if (storeError) throw new ApiError(500, 'DB_ERROR', storeError.message);
  if (!storeRow) throw new ApiError(404, 'STORE_NOT_FOUND', 'Storefront not found');

  const { data: rows, error: orderError } = await admin
    .from('orders')
    .select(
      'order_number, status, payment_status, tracking_number, created_at, total_cents, ' +
      'order_items(title, variant_title, quantity, line_total_cents, fulfillment_type), ' +
      'order_status_events(to_status, note, created_at), ' +
      'profiles!inner(email)'
    )
    .eq('order_number', body.orderNumber.toUpperCase())
    .eq('store_id', storeRow.id as string)
    .eq('profiles.email', body.email)
    .order('created_at', { referencedTable: 'order_status_events', ascending: true })
    .limit(1);

  if (orderError) throw new ApiError(500, 'DB_ERROR', orderError.message);
  const row = (rows ?? [])[0] as OrderLookupRow | undefined;
  // Constant 404 for EVERY miss — wrong store, wrong number, wrong email, or
  // a cancelled-account profile all look identical from the outside, so the
  // (order number, email) pair cannot be probed one half at a time.
  if (!row) {
    throw new ApiError(404, 'ORDER_NOT_FOUND',
      'No order matches that order number and email combination.');
  }

  const items = (row.order_items ?? []).map((item) => ({
    title: item.title,
    variantTitle: item.variant_title,
    quantity: item.quantity,
    lineTotalCents: item.line_total_cents,
    fulfillmentType: item.fulfillment_type,
  }));
  const timeline = (row.order_status_events ?? []).map((event) => ({
    toStatus: event.to_status,
    note: event.note,
    createdAt: event.created_at,
  }));

  return jsonOk(c, {
    order: {
      orderNumber: row.order_number,
      status: row.status,
      paymentStatus: row.payment_status,
      trackingNumber: row.tracking_number,
      placedAt: row.created_at,
      totalCents: row.total_cents,
      items,
      timeline,
    },
  }, 200);
});
