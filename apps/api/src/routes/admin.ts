import { Hono } from 'hono';
import { z } from 'zod';
import { AdminBatchStatusSchema, AdminModerateSchema } from '@easyshop/shared';
import {
  canUpdateUserRole,
  resolveProductAdminStatus,
  resolveStoreAdminStatus,
} from '../lib/admin-policy.js';
import { isValidUuid } from '../lib/cart-checkout-policy.js';
import { ApiError, jsonOk, parseJsonBody } from '../lib/errors.js';
import { mapProductRow, mapStoreRow } from '../lib/mappers.js';
import { createAdminClient } from '../lib/supabase.js';
import type { AppEnv } from '../lib/types.js';
import { requireSuperAdmin } from '../middleware/auth.js';

export const adminRoutes = new Hono<AppEnv>();

const AdminEntityPatchSchema = z
  .object({
    status: z.enum(['active', 'draft', 'archived', 'suspended', 'published', 'flagged', 'hidden']).optional(),
    isFeatured: z.boolean().optional(),
  })
  .refine((v) => v.status !== undefined || v.isFeatured !== undefined, {
    message: 'At least one of status or isFeatured is required',
  });

const AdminUserRoleSchema = z.object({
  role: z.enum(['customer', 'seller', 'super_admin']),
});

adminRoutes.patch('/admin/stores/:storeId', requireSuperAdmin, async (c) => {
  const storeId = c.req.param('storeId');
  if (!isValidUuid(storeId)) throw new ApiError(400, 'INVALID_STORE_ID', 'Invalid store ID');
  const body = await parseJsonBody(c, AdminEntityPatchSchema);
  const admin = createAdminClient(c.env);
  const updates: Record<string, unknown> = {};
  const nextStatus = resolveStoreAdminStatus(body.status);
  if (nextStatus !== undefined) updates.status = nextStatus;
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

// Bulk status changes for the super-admin queues (audit S1-C). One bulk
// UPDATE + per-item report: ids that do not exist simply do not match the
// WHERE clause and are reported notFound — the admin console is cross-tenant
// by design, so there is no ownership filter here. Rows already in the target
// status are re-set to the same value and reported ok (idempotent).
adminRoutes.post('/admin/stores/batch-status', requireSuperAdmin, async (c) => {
  const body = await parseJsonBody(c, AdminBatchStatusSchema);
  const targetStatus = body.action === 'activate' ? 'active' : 'suspended';
  const admin = createAdminClient(c.env);
  const { data: updated, error } = await admin
    .from('stores')
    .update({ status: targetStatus })
    .in('id', body.ids)
    .select('id');
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  const updatedIds = new Set((updated ?? []).map((row) => String(row.id)));
  const results = body.ids.map((id) =>
    updatedIds.has(id) ? { id, ok: true } : { id, ok: false, reason: 'NOT_FOUND' }
  );
  return jsonOk(c, {
    results,
    updated: updatedIds.size,
    notFound: body.ids.length - updatedIds.size,
  });
});

adminRoutes.post('/admin/products/batch-status', requireSuperAdmin, async (c) => {
  const body = await parseJsonBody(c, AdminBatchStatusSchema);
  const targetStatus = body.action === 'activate' ? 'active' : 'suspended';
  const admin = createAdminClient(c.env);
  const { data: updated, error } = await admin
    .from('products')
    .update({ status: targetStatus })
    .in('id', body.ids)
    .select('id');
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  const updatedIds = new Set((updated ?? []).map((row) => String(row.id)));
  const results = body.ids.map((id) =>
    updatedIds.has(id) ? { id, ok: true } : { id, ok: false, reason: 'NOT_FOUND' }
  );
  return jsonOk(c, {
    results,
    updated: updatedIds.size,
    notFound: body.ids.length - updatedIds.size,
  });
});

adminRoutes.patch('/admin/products/:productId', requireSuperAdmin, async (c) => {
  const productId = c.req.param('productId');
  if (!isValidUuid(productId)) throw new ApiError(400, 'INVALID_PRODUCT_ID', 'Invalid product ID');
  const body = await parseJsonBody(c, AdminEntityPatchSchema);
  const admin = createAdminClient(c.env);
  const updates: Record<string, unknown> = {};
  const nextStatus = resolveProductAdminStatus(body.status);
  if (nextStatus !== undefined) updates.status = nextStatus;
  if (body.isFeatured !== undefined) updates.is_featured = body.isFeatured;
  const { data, error } = await admin
    .from('products')
    .update(updates)
    .eq('id', productId)
    .select('*, stores(name, slug, currency)')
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

adminRoutes.patch('/admin/users/:userId', requireSuperAdmin, async (c) => {
  const userId = c.req.param('userId');
  const actorId = c.get('userId')!;
  if (!isValidUuid(userId)) throw new ApiError(400, 'INVALID_USER_ID', 'Invalid user ID');
  const body = await parseJsonBody(c, AdminUserRoleSchema);
  if (!canUpdateUserRole(actorId, userId, body.role)) {
    throw new ApiError(400, 'CANNOT_DEMOTE_SELF', 'You cannot remove your own super-admin role');
  }
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('profiles')
    .update({ role: body.role })
    .eq('id', userId)
    .select('id, email, full_name, avatar_url, role, created_at')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!data) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
  return jsonOk(c, {
    id: String(data.id),
    email: String(data.email ?? ''),
    fullName: String(data.full_name ?? ''),
    avatarUrl: data.avatar_url ?? null,
    role: data.role,
    createdAt: String(data.created_at ?? ''),
  });
});
