/**
 * Product reviews (verified-purchase weighted).
 *   GET  /marketplace/products/:slug/reviews — paginated published reviews
 *   POST /marketplace/products/:slug/reviews — create review (auth)
 */
import { Hono } from 'hono';
import type { Env, Variables } from '../types';
import { ok, conflict, unprocessable, HttpError } from '../lib/http';
import { paginationQuery } from '../lib/pagination';
import { reader, writer, toPage, getBody } from './helpers';
import { createReviewSchema } from '../contracts/requests';
import type { ProductReviewDto } from '../contracts/api-models';
import { requireAuth } from '../lib/auth';

export const reviewRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

interface ReviewRow {
  id: string; product_id: string; store_id: string | null; user_id: string;
  rating: number; title: string | null; body: string; status: string;
  order_id: string | null; created_at: string;
}

reviewRoutes.get('/products/:slug/reviews', async (c) => {
  const page = paginationQuery.parse({
    limit: c.req.query('limit'), cursor: c.req.query('cursor'),
  });
  const slug = c.req.param('slug');
  const db = reader(c);

  const { data: products } = await db.select<{ id: string }[]>('products', {
    params: { slug: `eq.${slug}`, select: 'id', limit: '1' },
  });
  const product = products?.[0];
  if (!product) return ok(c, toPage<ProductReviewDto>([], 0, page.limit, page.offset));

  const { data, total } = await db.select<ReviewRow[]>('product_reviews', {
    params: {
      product_id: `eq.${product.id}`,
      status: 'eq.published',
      select: '*',
      order: 'created_at.desc',
      limit: String(page.limit),
      offset: String(page.offset),
    },
    count: true,
  });
  const rows = data ?? [];

  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const profiles = new Map<string, { full_name: string | null; avatar_url: string | null }>();
  if (userIds.length > 0) {
    const { data: profileRows } = await db.select<{
      id: string; full_name: string | null; avatar_url: string | null;
    }[]>('profiles', {
      params: { id: `in.(${userIds.join(',')})`, select: 'id,full_name,avatar_url', limit: String(userIds.length) },
    });
    for (const p of profileRows ?? []) profiles.set(p.id, p);
  }

  const items: ProductReviewDto[] = rows.map((row) => {
    const profile = profiles.get(row.user_id);
    return {
      id: row.id,
      productId: row.product_id,
      userId: row.user_id,
      userName: profile?.full_name ?? null,
      userAvatar: profile?.avatar_url ?? null,
      rating: row.rating,
      title: row.title,
      body: row.body,
      images: [],
      verifiedPurchase: row.order_id !== null,
      createdAt: row.created_at,
    };
  });
  return ok(c, toPage(items, total, page.limit, page.offset));
});

reviewRoutes.post('/products/:slug/reviews', requireAuth, async (c) => {
  const input = await getBody(c, createReviewSchema);
  const slug = c.req.param('slug');
  const db = writer(c.env);

  const { data: products } = await db.select<{
    id: string; store_id: string; rating_avg: number; rating_count: number;
  }[]>('products', {
    params: { slug: `eq.${slug}`, select: 'id,store_id,rating_avg,rating_count', limit: '1' },
  });
  const product = products?.[0];
  if (!product) return ok(c, { created: false }, 404);

  // Verified purchase: any paid order containing this product by this customer.
  const { data: purchased } = await db.select<{ order_id: string }[]>('order_items', {
    params: {
      product_id: `eq.${product.id}`,
      select: 'order_id',
      limit: '5',
      order_id: 'not.is.null',
    },
  });
  let verified = false;
  if (purchased?.length) {
    const orderIds = purchased.map((p) => p.order_id);
    const { data: orders } = await db.select<{ id: string }[]>('orders', {
      params: {
        id: `in.(${orderIds.join(',')})`,
        customer_id: `eq.${c.var.user!.id}`,
        payment_status: 'in.(paid,cash_on_delivery,completed)',
        select: 'id',
        limit: '1',
      },
    });
    verified = (orders?.length ?? 0) > 0;
  }

  const { data: existing } = await db.select<{ id: string }[]>('product_reviews', {
    params: {
      product_id: `eq.${product.id}`, user_id: `eq.${c.var.user!.id}`,
      select: 'id', limit: '1',
    },
  });
  if (existing?.length) throw conflict('You have already reviewed this product');

  const { data: inserted } = await db.insert<{ id: string }[]>('product_reviews', {
    product_id: product.id,
    store_id: product.store_id,
    user_id: c.var.user!.id,
    rating: input.rating,
    title: input.title ?? null,
    body: input.body,
    status: 'published',
  }).catch((err: unknown) => {
    if (err instanceof HttpError) throw unprocessable(err.message, err.details);
    throw err;
  });

  // Interim aggregate recompute (bounded); upgrade path: SQL RPC.
  const { data: ratings } = await db.select<{ rating: number }[]>('product_reviews', {
    params: { product_id: `eq.${product.id}`, status: 'eq.published', select: 'rating', limit: '1000' },
  });
  if (ratings && ratings.length > 0) {
    const avg = ratings.reduce((s, r) => s + r.rating, 0) / ratings.length;
    await db.update('products', {
      rating_avg: Math.round(avg * 100) / 100,
      rating_count: ratings.length,
    }, { params: { id: `eq.${product.id}` } });
  }
  return ok(c, { id: (inserted as unknown as { id: string }[] | null)?.[0]?.id ?? null, verifiedPurchase: verified }, 201);
});
