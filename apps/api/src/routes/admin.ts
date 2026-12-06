import { Hono } from 'hono';
import { AdminModerateSchema } from '@easyshop/shared';
import { isValidUuid } from '../lib/cart-checkout-policy.js';
import { ApiError, jsonOk, parseJsonBody } from '../lib/errors.js';
import { mapProductRow, mapStoreRow } from '../lib/mappers.js';
import { createAdminClient } from '../lib/supabase.js';
import type { AppEnv } from '../lib/types.js';
import { requireSuperAdmin } from '../middleware/auth.js';

export const adminRoutes = new Hono<AppEnv>();

adminRoutes.patch('/admin/stores/:storeId', requireSuperAdmin, async (c) => {
  const storeId = c.req.param('storeId');
  if (!isValidUuid(storeId)) throw new ApiError(400, 'INVALID_STORE_ID', 'Invalid store ID');
  const body = await parseJsonBody(c, AdminModerateSchema);
  const admin = createAdminClient(c.env);
  const updates: Record<string, unknown> = {
    status: body.status === 'suspended' || body.status === 'hidden' ? 'suspended' : 'active',
  };
  if (body.isFeatured !== undefined) updates.is_featured = body.isFeatured;

  const { data, error } = await admin
    .from('stores')
    .update(updates)
    .eq('id', storeId)
    .select('*')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!data) throw new ApiError(404, 'STORE_NOT_FOUND', 'Store not found');
  return jsonOk(c, mapStoreRow(data));
});

adminRoutes.patch('/admin/products/:productId', requireSuperAdmin, async (c) => {
  const productId = c.req.param('productId');
  if (!isValidUuid(productId)) throw new ApiError(400, 'INVALID_PRODUCT_ID', 'Invalid product ID');
  const body = await parseJsonBody(c, AdminModerateSchema);
  const admin = createAdminClient(c.env);
  const updates: Record<string, unknown> = {
    status: body.status === 'suspended' || body.status === 'hidden' ? 'suspended' : 'active',
  };
  if (body.isFeatured !== undefined) updates.is_featured = body.isFeatured;

  const { data, error } = await admin
    .from('products')
    .update(updates)
    .eq('id', productId)
    .select('*')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!data) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
  return jsonOk(c, mapProductRow(data));
});

adminRoutes.patch('/admin/moderation/:kind/:id', requireSuperAdmin, async (c) => {
  const kind = c.req.param('kind');
  const id = c.req.param('id');
  if (!isValidUuid(id)) throw new ApiError(400, 'INVALID_ID', 'Invalid record ID');
  const body = await parseJsonBody(c, AdminModerateSchema);
  const admin = createAdminClient(c.env);
  const table =
    kind === 'product-review'
      ? 'product_reviews'
      : kind === 'store-review'
        ? 'store_reviews'
        : kind === 'qna'
          ? 'product_qna'
          : null;
  if (!table) throw new ApiError(400, 'INVALID_KIND', 'Moderation kind must be product-review | store-review | qna');

  const modStatus = body.status === 'hidden' || body.status === 'flagged' ? body.status : 'published';
  const { data, error } = await admin.from(table).update({ status: modStatus }).eq('id', id).select('*').maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!data) throw new ApiError(404, 'NOT_FOUND', 'Moderation target not found');
  return jsonOk(c, data);
});
