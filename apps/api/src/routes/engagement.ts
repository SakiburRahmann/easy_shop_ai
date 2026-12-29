import { Hono } from 'hono';
import { z } from 'zod';
import { CreateQnaQuestionSchema, CreateReviewSchema } from '@easyshop/shared';
import { ApiError, jsonOk, parseJsonBody } from '../lib/errors.js';
import { isValidUuid } from '../lib/security.js';
import { mapProductRow, mapStoreRow } from '../lib/mappers.js';
import { createNotificationWithPush } from '../lib/push-notifications.js';
import { createAdminClient } from '../lib/supabase.js';
import { requireAuth } from '../middleware/auth.js';
import { engagementWriteLimiter } from '../middleware/limiters.js';
import type { AppEnv } from '../lib/types.js';

export const engagementRoutes = new Hono<AppEnv>();

/**
 * A review counts as a "verified purchase" when the reviewer has a PAID order
 * for that product (product reviews) or at that store (store reviews).
 * Computed at submission time and stored (migration 2010), so the PDP payload
 * needs no extra joins and the badge can never contradict the orders ledger.
 */
async function hasPaidPurchase(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  target: { productId?: string; storeId?: string }
): Promise<boolean> {
  if (target.productId) {
    const { data } = await admin
      .from('order_items')
      .select('id, orders!inner(customer_id, payment_status)')
      .eq('product_id', target.productId)
      .eq('orders.customer_id', userId)
      .eq('orders.payment_status', 'paid')
      .limit(1);
    return Boolean(data && data.length > 0);
  }
  const { data } = await admin
    .from('orders')
    .select('id')
    .eq('store_id', target.storeId ?? '')
    .eq('customer_id', userId)
    .eq('payment_status', 'paid')
    .limit(1);
  return Boolean(data && data.length > 0);
}

engagementRoutes.post('/products/:productId/reviews', requireAuth, engagementWriteLimiter.middleware, async (c) => {
  const userId = c.get('userId')!;
  const productId = c.req.param('productId');
  if (!isValidUuid(productId)) throw new ApiError(400, 'INVALID_ID', 'Invalid product id');
  const body = (await parseJsonBody(c, CreateReviewSchema as never)) as {
    rating: number;
    title?: string;
    body: string;
  };
  const admin = createAdminClient(c.env);

  const { data: prod } = await admin
    .from('products')
    .select('id, store_id, status, stores(status)')
    .eq('id', productId)
    .maybeSingle();
  const prodStore = (Array.isArray(prod?.stores) ? prod.stores[0] : prod?.stores) as Record<string, unknown> | null | undefined;
  if (!prod || (prod.status && prod.status !== 'active') || (prodStore?.status && prodStore.status !== 'active')) {
    throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
  }

  const { data: review, error } = await admin
    .from('product_reviews')
    .upsert(
      {
        product_id: productId,
        store_id: prod.store_id,
        user_id: userId,
        rating: body.rating,
        title: body.title ?? '',
        body: body.body,
        verified_purchase: await hasPaidPurchase(admin, userId, { productId }),
      },
      { onConflict: 'product_id,user_id' }
    )
    .select('*')
    .single();

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, { review }, 201);
});

const ReviewVoteSchema = z.object({
  vote: z.union([z.literal(1), z.literal(-1)]),
});

/**
 * POST /products/:productId/reviews/:reviewId/votes — "Was this review
 * helpful?" (+1 / -1), Amazon-style. One vote per user per review (unique
 * index): re-voting upserts, so switching helpfulness is a single call.
 * Aggregated counts are surfaced in the PDP payload (marketplace.ts).
 */
engagementRoutes.post('/products/:productId/reviews/:reviewId/votes', requireAuth, engagementWriteLimiter.middleware, async (c) => {
  const userId = c.get('userId')!;
  const productId = c.req.param('productId');
  const reviewId = c.req.param('reviewId');
  if (!isValidUuid(productId) || !isValidUuid(reviewId)) {
    throw new ApiError(400, 'INVALID_ID', 'Invalid product or review id');
  }
  const body = (await parseJsonBody(c, ReviewVoteSchema as never)) as { vote: 1 | -1 };
  const admin = createAdminClient(c.env);

  const { data: review } = await admin
    .from('product_reviews')
    .select('id, status')
    .eq('id', reviewId)
    .eq('product_id', productId)
    .maybeSingle();
  if (!review || (review.status && review.status !== 'published')) {
    throw new ApiError(404, 'REVIEW_NOT_FOUND', 'Review not found for this product');
  }

  const { error } = await admin
    .from('product_review_votes')
    .upsert({ review_id: reviewId, user_id: userId, vote: body.vote }, { onConflict: 'review_id,user_id' });
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, { saved: true, vote: body.vote }, 201);
});

engagementRoutes.delete('/products/:productId/reviews/:reviewId/votes', requireAuth, engagementWriteLimiter.middleware, async (c) => {
  const productId = c.req.param('productId');
  const reviewId = c.req.param('reviewId');
  if (!isValidUuid(productId) || !isValidUuid(reviewId)) {
    throw new ApiError(400, 'INVALID_ID', 'Invalid product or review id');
  }
  const userId = c.get('userId')!;
  const admin = createAdminClient(c.env);
  const { error: delVoteErr } = await admin
    .from('product_review_votes')
    .delete()
    .eq('review_id', reviewId)
    .eq('user_id', userId);
  if (delVoteErr) throw new ApiError(500, 'DB_ERROR', delVoteErr.message);
  return jsonOk(c, { saved: false });
});

engagementRoutes.post('/stores/:storeId/reviews', requireAuth, engagementWriteLimiter.middleware, async (c) => {
  const userId = c.get('userId')!;
  const storeId = c.req.param('storeId');
  if (!isValidUuid(storeId)) throw new ApiError(400, 'INVALID_ID', 'Invalid store id');
  const body = (await parseJsonBody(c, CreateReviewSchema as never)) as {
    rating: number;
    title?: string;
    body: string;
  };
  const admin = createAdminClient(c.env);

  const { data: store } = await admin
    .from('stores')
    .select('id, status')
    .eq('id', storeId)
    .maybeSingle();
  if (!store || (store.status && store.status !== 'active')) {
    throw new ApiError(404, 'STORE_NOT_FOUND', 'Store not found');
  }

  const { data: review, error } = await admin
    .from('store_reviews')
    .upsert(
      {
        store_id: storeId,
        user_id: userId,
        rating: body.rating,
        title: body.title ?? '',
        body: body.body,
        verified_purchase: await hasPaidPurchase(admin, userId, { storeId }),
      },
      { onConflict: 'store_id,user_id' }
    )
    .select('*')
    .single();

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, { review }, 201);
});

engagementRoutes.post('/products/:productId/qna', requireAuth, engagementWriteLimiter.middleware, async (c) => {
  const userId = c.get('userId')!;
  const productId = c.req.param('productId');
  if (!isValidUuid(productId)) throw new ApiError(400, 'INVALID_ID', 'Invalid product id');
  const body = await parseJsonBody(c, CreateQnaQuestionSchema);
  const admin = createAdminClient(c.env);

  const { data: prod } = await admin
    .from('products')
    .select('id, store_id, status, stores(owner_id, status)')
    .eq('id', productId)
    .maybeSingle();
  const qnaStoreRaw = Array.isArray(prod?.stores) ? prod?.stores[0] : prod?.stores;
  const qnaStore = (qnaStoreRaw ?? null) as Record<string, unknown> | null;
  if (!prod || (prod.status && prod.status !== 'active') || (qnaStore?.status && qnaStore.status !== 'active')) {
    throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
  }

  const { data: question, error } = await admin
    .from('product_qna')
    .insert({
      product_id: productId,
      store_id: prod.store_id,
      user_id: userId,
      question: body.question,
    })
    .select('*')
    .single();

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  const rawStore = Array.isArray(prod.stores) ? prod.stores[0] : prod.stores;
  const storeRel = (rawStore ?? null) as Record<string, unknown> | null;
  if (storeRel?.owner_id) {
    await createNotificationWithPush(admin, {
      userId: String(storeRel.owner_id),
      storeId: String(prod.store_id),
      type: 'product_question',
      title: 'New product Q&A question',
      body: body.question.slice(0, 140),
      link: `/seller?storeId=${prod.store_id}&tab=products`,
    });
  }

  return jsonOk(c, { question }, 201);
});

engagementRoutes.get('/me/wishlist', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  // Hard cap: this used to be an unbounded query — a hoarder account with
  // thousands of saved rows paid a huge DB read + JSON payload on every visit.
  // ?limit is supported for paging clients; default 100 covers every current UI.
  const rawLimit = Number(c.req.query('limit'));
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.trunc(rawLimit), 200) : 100;
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('wishlists')
    .select('product_id, created_at, products(*, product_variants(*), stores(name, slug, currency, status))')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  const products = (data ?? [])
    .map((r) => (Array.isArray(r.products) ? r.products[0] : r.products) as Record<string, unknown> | null)
    .filter((prod): prod is Record<string, unknown> => {
      if (!prod) return false;
      if (prod.status && prod.status !== 'active') return false;
      const st = (Array.isArray(prod.stores) ? prod.stores[0] : prod.stores) as Record<string, unknown> | null | undefined;
      if (st?.status && st.status !== 'active') return false;
      return true;
    })
    .map((prod) => mapProductRow(prod));
  return jsonOk(c, { products });
});

engagementRoutes.post('/me/wishlist/:productId', requireAuth, engagementWriteLimiter.middleware, async (c) => {
  const userId = c.get('userId')!;
  const productId = c.req.param('productId');
  if (!isValidUuid(productId)) throw new ApiError(400, 'INVALID_ID', 'Invalid product id');
  const admin = createAdminClient(c.env);
  const { data: prod } = await admin
    .from('products')
    .select('id, status, stores(status)')
    .eq('id', productId)
    .maybeSingle();
  const wishStore = (Array.isArray(prod?.stores) ? prod.stores[0] : prod?.stores) as Record<string, unknown> | null | undefined;
  if (!prod || (prod.status && prod.status !== 'active') || (wishStore?.status && wishStore.status !== 'active')) {
    throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
  }
  const { error } = await admin
    .from('wishlists')
    .upsert({ user_id: userId, product_id: productId }, { onConflict: 'user_id,product_id' });
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, { saved: true }, 201);
});

engagementRoutes.delete('/me/wishlist/:productId', requireAuth, engagementWriteLimiter.middleware, async (c) => {
  const userId = c.get('userId')!;
  const productId = c.req.param('productId');
  if (!isValidUuid(productId)) throw new ApiError(400, 'INVALID_ID', 'Invalid product id');
  const admin = createAdminClient(c.env);
  const { error: delWishErr } = await admin
    .from('wishlists')
    .delete()
    .eq('user_id', userId)
    .eq('product_id', productId);
  if (delWishErr) throw new ApiError(500, 'DB_ERROR', delWishErr.message);
  return jsonOk(c, { saved: false });
});

/**
 * GET /me/recently-viewed — Etsy-style personalized recency feed.
 *
 * Established marketplaces keep a signed-in shopper's recently-viewed rail on
 * the homepage and PDP (Etsy keeps it cross-device for 45 days). Both of our
 * analytics ingestion paths (`POST /stores/:slug/analytics/events` and
 * `POST /analytics/track`) already attach `user_id` to `product_view` events,
 * so this reads existing rows — zero new write paths, no migration.
 *
 * Behavior: fetch the user's latest product_view events, dedup by product
 * keeping the most recent occurrence, then hydrate only still-active products
 * while preserving recency order. Unavailable (archived/suspended/deleted)
 * products silently drop out instead of breaking the rail.
 */
engagementRoutes.get('/me/recently-viewed', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const rawLimit = Number(c.req.query('limit'));
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.trunc(rawLimit), 24) : 12;

  const admin = createAdminClient(c.env);
  const { data: events, error } = await admin
    .from('store_analytics_events')
    .select('product_id, created_at')
    .eq('user_id', userId)
    .eq('event_type', 'product_view')
    .not('product_id', 'is', null)
    .order('created_at', { ascending: false })
    .limit(120);
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  const recentIds: string[] = [];
  for (const event of events ?? []) {
    const pid = String(event.product_id);
    if (!recentIds.includes(pid)) recentIds.push(pid);
    if (recentIds.length >= limit) break;
  }
  if (recentIds.length === 0) return jsonOk(c, { products: [] });

  const { data: rows, error: prodError } = await admin
    .from('products')
    .select('*, stores(name, slug, currency)')
    .in('id', recentIds)
    .eq('status', 'active');
  if (prodError) throw new ApiError(500, 'DB_ERROR', prodError.message);

  const byId = new Map((rows ?? []).map((row) => [String(row.id), row]));
  const products = recentIds
    .map((id) => byId.get(id))
    .filter((row): row is Record<string, unknown> => Boolean(row))
    .map((row) => mapProductRow(row));
  return jsonOk(c, { products });
});


engagementRoutes.get('/me/following', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  // Same unbounded-query hard cap as /me/wishlist above.
  const rawLimit = Number(c.req.query('limit'));
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.trunc(rawLimit), 200) : 100;
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('store_follows')
    .select('store_id, created_at, stores(*)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  const stores = (data ?? [])
    .filter((r) => Boolean(r.stores))
    .map((r) => mapStoreRow((Array.isArray(r.stores) ? r.stores[0] : r.stores) as Record<string, unknown>));
  return jsonOk(c, { stores });
});

engagementRoutes.post('/stores/:storeId/follow', requireAuth, engagementWriteLimiter.middleware, async (c) => {
  const userId = c.get('userId')!;
  const storeId = c.req.param('storeId');
  if (!isValidUuid(storeId)) throw new ApiError(400, 'INVALID_ID', 'Invalid store id');
  const admin = createAdminClient(c.env);
  const { data: store } = await admin
    .from('stores')
    .select('id, status')
    .eq('id', storeId)
    .maybeSingle();
  if (!store || (store.status && store.status !== 'active')) {
    throw new ApiError(404, 'STORE_NOT_FOUND', 'Store not found');
  }
  const { error } = await admin
    .from('store_follows')
    .upsert({ user_id: userId, store_id: storeId }, { onConflict: 'user_id,store_id' });
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, { following: true }, 201);
});

engagementRoutes.delete('/stores/:storeId/follow', requireAuth, engagementWriteLimiter.middleware, async (c) => {
  const userId = c.get('userId')!;
  const storeId = c.req.param('storeId');
  if (!isValidUuid(storeId)) throw new ApiError(400, 'INVALID_ID', 'Invalid store id');
  const admin = createAdminClient(c.env);
  const { error: delFollowErr } = await admin
    .from('store_follows')
    .delete()
    .eq('user_id', userId)
    .eq('store_id', storeId);
  if (delFollowErr) throw new ApiError(500, 'DB_ERROR', delFollowErr.message);
  return jsonOk(c, { following: false });
});
