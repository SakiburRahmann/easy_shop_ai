import { Hono } from 'hono';
import { CreateQnaQuestionSchema, CreateReviewSchema } from '@easyshop/shared';
import { ApiError, jsonOk, parseJsonBody } from '../lib/errors.js';
import { isValidUuid } from '../lib/security.js';
import { mapProductRow, mapStoreRow } from '../lib/mappers.js';
import { createAdminClient } from '../lib/supabase.js';
import { requireAuth } from '../middleware/auth.js';
import type { AppEnv } from '../lib/types.js';

export const engagementRoutes = new Hono<AppEnv>();

engagementRoutes.post('/products/:productId/reviews', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const productId = c.req.param('productId');
  if (!isValidUuid(productId)) throw new ApiError(400, 'INVALID_ID', 'Invalid product id');
  const body = (await parseJsonBody(c, CreateReviewSchema as never)) as {
    rating: number;
    title?: string;
    body: string;
  };
  const admin = createAdminClient(c.env);

  const { data: prod } = await admin.from('products').select('id, store_id').eq('id', productId).maybeSingle();
  if (!prod) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found');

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
      },
      { onConflict: 'product_id,user_id' }
    )
    .select('*')
    .single();

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, { review }, 201);
});

engagementRoutes.post('/stores/:storeId/reviews', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const storeId = c.req.param('storeId');
  if (!isValidUuid(storeId)) throw new ApiError(400, 'INVALID_ID', 'Invalid store id');
  const body = (await parseJsonBody(c, CreateReviewSchema as never)) as {
    rating: number;
    title?: string;
    body: string;
  };
  const admin = createAdminClient(c.env);

  const { data: store } = await admin.from('stores').select('id').eq('id', storeId).maybeSingle();
  if (!store) throw new ApiError(404, 'STORE_NOT_FOUND', 'Store not found');

  const { data: review, error } = await admin
    .from('store_reviews')
    .upsert(
      {
        store_id: storeId,
        user_id: userId,
        rating: body.rating,
        title: body.title ?? '',
        body: body.body,
      },
      { onConflict: 'store_id,user_id' }
    )
    .select('*')
    .single();

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, { review }, 201);
});

engagementRoutes.post('/products/:productId/qna', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const productId = c.req.param('productId');
  if (!isValidUuid(productId)) throw new ApiError(400, 'INVALID_ID', 'Invalid product id');
  const body = await parseJsonBody(c, CreateQnaQuestionSchema);
  const admin = createAdminClient(c.env);

  const { data: prod } = await admin
    .from('products')
    .select('id, store_id, stores(owner_id)')
    .eq('id', productId)
    .maybeSingle();
  if (!prod) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found');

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
    await admin.from('notifications').insert({
      user_id: storeRel.owner_id,
      store_id: prod.store_id,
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
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('wishlists')
    .select('product_id, created_at, products(*, stores(name, slug))')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  const products = (data ?? [])
    .filter((r) => Boolean(r.products))
    .map((r) => mapProductRow((Array.isArray(r.products) ? r.products[0] : r.products) as Record<string, unknown>));
  return jsonOk(c, { products });
});

engagementRoutes.post('/me/wishlist/:productId', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const productId = c.req.param('productId');
  if (!isValidUuid(productId)) throw new ApiError(400, 'INVALID_ID', 'Invalid product id');
  const admin = createAdminClient(c.env);
  const { data: prod } = await admin.from('products').select('id').eq('id', productId).maybeSingle();
  if (!prod) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
  const { error } = await admin
    .from('wishlists')
    .upsert({ user_id: userId, product_id: productId }, { onConflict: 'user_id,product_id' });
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, { saved: true }, 201);
});

engagementRoutes.delete('/me/wishlist/:productId', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const productId = c.req.param('productId');
  if (!isValidUuid(productId)) throw new ApiError(400, 'INVALID_ID', 'Invalid product id');
  const admin = createAdminClient(c.env);
  await admin.from('wishlists').delete().eq('user_id', userId).eq('product_id', productId);
  return jsonOk(c, { saved: false });
});

engagementRoutes.get('/me/following', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('store_follows')
    .select('store_id, created_at, stores(*)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  const stores = (data ?? [])
    .filter((r) => Boolean(r.stores))
    .map((r) => mapStoreRow((Array.isArray(r.stores) ? r.stores[0] : r.stores) as Record<string, unknown>));
  return jsonOk(c, { stores });
});

engagementRoutes.post('/stores/:storeId/follow', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const storeId = c.req.param('storeId');
  if (!isValidUuid(storeId)) throw new ApiError(400, 'INVALID_ID', 'Invalid store id');
  const admin = createAdminClient(c.env);
  const { data: store } = await admin.from('stores').select('id').eq('id', storeId).maybeSingle();
  if (!store) throw new ApiError(404, 'STORE_NOT_FOUND', 'Store not found');
  const { error } = await admin
    .from('store_follows')
    .upsert({ user_id: userId, store_id: storeId }, { onConflict: 'user_id,store_id' });
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, { following: true }, 201);
});

engagementRoutes.delete('/stores/:storeId/follow', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const storeId = c.req.param('storeId');
  if (!isValidUuid(storeId)) throw new ApiError(400, 'INVALID_ID', 'Invalid store id');
  const admin = createAdminClient(c.env);
  await admin.from('store_follows').delete().eq('user_id', userId).eq('store_id', storeId);
  return jsonOk(c, { following: false });
});
