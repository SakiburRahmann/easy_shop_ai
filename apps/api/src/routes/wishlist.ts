/**
 * Wishlist (PRD §3.1: customers save favorite products).
 *   GET    /wishlist             — current user's wishlist with product cards
 *   POST   /wishlist             — add a product
 *   DELETE /wishlist/:productId  — remove a product
 */
import { Hono } from 'hono';
import type { Env, Variables } from '../types';
import { ok, unprocessable, HttpError } from '../lib/http';
import { reader, writer, mapProductCard } from './helpers';
import { requireAuth } from '../lib/auth';
import type { ProductCard } from '../contracts/api-models';
import { z } from 'zod';
import { badRequest } from '../lib/http';

export const wishlistRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

interface WishRow { user_id: string; product_id: string; created_at: string }

wishlistRoutes.get('/', requireAuth, async (c) => {
  const db = reader(c);
  const { data } = await db.select<WishRow[]>('wishlists', {
    params: { user_id: `eq.${c.var.user!.id}`, select: '*', order: 'created_at.desc', limit: '200' },
  });
  const rows = data ?? [];
  if (rows.length === 0) return ok(c, { items: [] as ProductCard[] });

  const productIds = rows.map((r) => r.product_id);
  const { data: products } = await db.select<Record<string, never>[]>('products', {
    params: {
      id: `in.(${productIds.join(',')})`,
      status: 'eq.active',
      select: 'id,slug,store_id,title,subtitle,category_id,subcategory_id,fulfillment_type,price_cents,compare_at_price_cents,images,rating_avg,rating_count,sales_count,stock_qty,track_inventory,is_featured',
      limit: String(productIds.length),
    },
  });
  const storeIds = [...new Set((products ?? []).map((p) => (p as unknown as { store_id: string }).store_id))];
  const storeMap = new Map<string, { slug: string; name: string }>();
  if (storeIds.length > 0) {
    const { data: stores } = await db.select<{ id: string; slug: string; name: string }[]>('stores', {
      params: { id: `in.(${storeIds.join(',')})`, select: 'id,slug,name', limit: String(storeIds.length) },
    });
    for (const s of stores ?? []) storeMap.set(s.id, s);
  }
  const items: ProductCard[] = (products ?? []).map((p) => {
    const row = p as unknown as { store_id: string } & Record<string, never>;
    return mapProductCard(row as never, storeMap.get(row.store_id));
  });
  return ok(c, { items });
});

wishlistRoutes.post('/', requireAuth, async (c) => {
  const body = z.object({ productId: z.string().uuid() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw badRequest('productId (uuid) is required');
  const productId = body.data.productId;
  const db = writer(c.env);

  const { data: exists } = await db.select<{ product_id: string }[]>('wishlists', {
    params: { user_id: `eq.${c.var.user!.id}`, product_id: `eq.${productId}`, select: 'product_id', limit: '1' },
  });
  if (exists?.length) return ok(c, { productId, saved: true });

  await db.insert('wishlists', { user_id: c.var.user!.id, product_id: productId })
    .catch((err: unknown) => {
      if (err instanceof HttpError) throw unprocessable(err.message, err.details);
      throw err;
    });
  return ok(c, { productId, saved: true }, 201);
});

wishlistRoutes.delete('/:productId', requireAuth, async (c) => {
  const productId = c.req.param('productId');
  await writer(c.env).remove('wishlists', {
    params: { user_id: `eq.${c.var.user!.id}`, product_id: `eq.${productId}` },
  });
  return ok(c, { productId, saved: false });
});
