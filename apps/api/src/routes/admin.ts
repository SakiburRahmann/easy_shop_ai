import { Hono } from 'hono';
import { z } from 'zod';
import { AdminBatchStatusSchema, AdminModerateSchema } from '@easyshop/shared';
import {
  canUpdateUserRole,
  resolveProductAdminStatus,
  resolveStoreAdminStatus,
} from '../lib/admin-policy.js';
import { logAdminAction } from '../lib/audit.js';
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
  const actorId = c.get('userId')!;
  if (!isValidUuid(storeId)) throw new ApiError(400, 'INVALID_STORE_ID', 'Invalid store ID');
  const body = await parseJsonBody(c, AdminEntityPatchSchema);
  const admin = createAdminClient(c.env);
  // Before/after capture for the audit trail (migration 2016): one extra
  // read on a rare, low-volume admin mutation is the cost of an honest
  // "from -> to" record instead of a valueless "was touched" row.
  const { data: before } = await admin
    .from('stores')
    .select('status, is_featured')
    .eq('id', storeId)
    .maybeSingle();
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
  const details: Record<string, unknown> = {};
  if (nextStatus !== undefined) {
    details.status = { from: before?.status ?? null, to: nextStatus };
  }
  if (body.isFeatured !== undefined) {
    details.isFeatured = { from: before?.is_featured ?? null, to: body.isFeatured };
  }
  await logAdminAction(admin, {
    actorId,
    action: 'store.status_update',
    entityKind: 'store',
    entityId: storeId,
    details,
  });
  return jsonOk(c, mapStoreRow(data));
});

// Bulk status changes for the super-admin queues (audit S1-C). One bulk
// UPDATE + per-item report: ids that do not exist simply do not match the
// WHERE clause and are reported notFound — the admin console is cross-tenant
// by design, so there is no ownership filter here. Rows already in the target
// status are re-set to the same value and reported ok (idempotent).
// Audit trail for the bulk lanes (migration 2016): one append-only row PER
// MUTATED entity (not per request) so "history of this store" stays a plain
// (entity_kind, entity_id) index lookup. Rows that did not exist were never
// mutated and are not logged.
adminRoutes.post('/admin/stores/batch-status', requireSuperAdmin, async (c) => {
  const body = await parseJsonBody(c, AdminBatchStatusSchema);
  const actorId = c.get('userId')!;
  const targetStatus = body.action === 'activate' ? 'active' : 'suspended';
  const admin = createAdminClient(c.env);
  const { data: beforeRows } = await admin
    .from('stores')
    .select('id, status')
    .in('id', body.ids);
  const before = new Map((beforeRows ?? []).map((row) => [String(row.id), String(row.status)]));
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
  await logAdminAction(
    admin,
    [...updatedIds].map((id) => ({
      actorId,
      action: 'store.batch_status',
      entityKind: 'store',
      entityId: id,
      details: {
        from: before.get(id) ?? null,
        to: targetStatus,
        batch: { requested: body.ids.length, notFound: body.ids.length - updatedIds.size },
      },
    })),
  );
  return jsonOk(c, {
    results,
    updated: updatedIds.size,
    notFound: body.ids.length - updatedIds.size,
  });
});

adminRoutes.post('/admin/products/batch-status', requireSuperAdmin, async (c) => {
  const body = await parseJsonBody(c, AdminBatchStatusSchema);
  const actorId = c.get('userId')!;
  const targetStatus = body.action === 'activate' ? 'active' : 'suspended';
  const admin = createAdminClient(c.env);
  const { data: beforeRows } = await admin
    .from('products')
    .select('id, status')
    .in('id', body.ids);
  const before = new Map((beforeRows ?? []).map((row) => [String(row.id), String(row.status)]));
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
  await logAdminAction(
    admin,
    [...updatedIds].map((id) => ({
      actorId,
      action: 'product.batch_status',
      entityKind: 'product',
      entityId: id,
      details: {
        from: before.get(id) ?? null,
        to: targetStatus,
        batch: { requested: body.ids.length, notFound: body.ids.length - updatedIds.size },
      },
    })),
  );
  return jsonOk(c, {
    results,
    updated: updatedIds.size,
    notFound: body.ids.length - updatedIds.size,
  });
});

adminRoutes.patch('/admin/products/:productId', requireSuperAdmin, async (c) => {
  const productId = c.req.param('productId');
  const actorId = c.get('userId')!;
  if (!isValidUuid(productId)) throw new ApiError(400, 'INVALID_PRODUCT_ID', 'Invalid product ID');
  const body = await parseJsonBody(c, AdminEntityPatchSchema);
  const admin = createAdminClient(c.env);
  const { data: before } = await admin
    .from('products')
    .select('status, is_featured')
    .eq('id', productId)
    .maybeSingle();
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
  const details: Record<string, unknown> = {};
  if (nextStatus !== undefined) {
    details.status = { from: before?.status ?? null, to: nextStatus };
  }
  if (body.isFeatured !== undefined) {
    details.isFeatured = { from: before?.is_featured ?? null, to: body.isFeatured };
  }
  await logAdminAction(admin, {
    actorId,
    action: 'product.status_update',
    entityKind: 'product',
    entityId: productId,
    details,
  });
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
  const { data: before } = await admin.from(table).select('status').eq('id', id).maybeSingle();
  const { data, error } = await admin.from(table).update({ status: modStatus }).eq('id', id).select('*').maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!data) throw new ApiError(404, 'NOT_FOUND', 'Moderation target not found');
  await logAdminAction(admin, {
    actorId: c.get('userId')!,
    action: 'moderation.status_update',
    entityKind: kind,
    entityId: id,
    details: { from: before?.status ?? null, to: modStatus },
  });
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
  // Role changes are the highest-stakes admin mutation (privilege grants) —
  // the audit row records the transition without copying PII (no email).
  const { data: before } = await admin.from('profiles').select('role').eq('id', userId).maybeSingle();
  const { data, error } = await admin
    .from('profiles')
    .update({ role: body.role })
    .eq('id', userId)
    .select('id, email, full_name, avatar_url, role, created_at')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!data) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
  await logAdminAction(admin, {
    actorId,
    action: 'user.role_update',
    entityKind: 'user',
    entityId: userId,
    details: { from: before?.role ?? null, to: body.role },
  });
  return jsonOk(c, {
    id: String(data.id),
    email: String(data.email ?? ''),
    fullName: String(data.full_name ?? ''),
    avatarUrl: data.avatar_url ?? null,
    role: data.role,
    createdAt: String(data.created_at ?? ''),
  });
});
