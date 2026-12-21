import { Hono } from 'hono';
import type { Context } from 'hono';
import type { SupabaseClient } from '@supabase/supabase-js';
import { StoresDirectoryQuerySchema } from '@easyshop/shared';
import { withEdgeCache } from '../lib/edge-cache.js';
import { ApiError, jsonOk, parseQuery } from '../lib/errors.js';
import { mapProductRow, mapStoreRow, mapWebsiteRow } from '../lib/mappers.js';
import { capMetadata, isValidUuid } from '../lib/security.js';
import { sanitizeIlikeSearchTerm } from '../lib/search-query.js';
import { buildPaginatedMeta, createAdminClient, getPaginationRange } from '../lib/supabase.js';
import { embedQuery, inMemoryPaginate, vectorToText } from '../lib/semantic.js';
import { analyticsTrackLimiter } from '../middleware/limiters.js';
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
  const [websiteRes, collectionsRes, productsRes, reviewsRes, aiRes, contentsRes] = await Promise.all([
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
  ]);

  const website = websiteRes.data ? mapWebsiteRow(websiteRes.data) : null;

  c.header('Cache-Control', 'public, max-age=15, stale-while-revalidate=30');
  return jsonOk(c, {
    store: mapStoreRow(storeRow),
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
