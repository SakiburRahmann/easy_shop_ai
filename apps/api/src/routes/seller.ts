import { Hono } from 'hono';
import { z } from 'zod';
import {
  AnswerQnaSchema,
  BatchProductStatusSchema,
  CreateCollectionSchema,
  CreateDiscountSchema,
  CreateProductSchema,
  CreateStoreContentSchema,
  CreateStorePostSchema,
  CreateStoreSchema,
  ImportProductsSchema,
  RespondQuoteRequestSchema,
  ResolveReturnRequestSchema,
  UpdateOrderStatusSchema,
  UpdateProductSchema,
  UpdateStorePostSchema,
  UpdateStoreSchema,
  UpsertShippingProfileSchema,
  UpdateDiscountSchema,
  createDefaultAst,
  isValidCategoryPair,
  sanitizeText,
  SELLER_LEAD_STATUSES,
  slugifyStorePostTitle,
  statusAfterReturnRejection,
} from '@easyshop/shared';
import { ApiError, jsonOk, parseJsonBody } from '../lib/errors.js';
import { restockPhysicalItems } from '../lib/order-restock.js';
import { isAllowedMediaMimeType, isValidUuid, verifyMediaMagicBytes } from '../lib/security.js';
import {
  aggregateStoreCustomers,
  isReturnTransitionAllowed,
  isSellerOrderTransitionAllowed,
} from '../lib/seller-metrics.js';
import {
  mapChatConversationRow,
  mapChatMessageRow,
  mapOrderRow,
  mapProductRow,
  mapStoreRow,
  mapWebsiteRow,
} from '../lib/mappers.js';
import { createNotificationWithPush } from '../lib/push-notifications.js';
import { createAdminClient } from '../lib/supabase.js';
import type { AppEnv } from '../lib/types.js';
import { assertStoreOwner, requireAuth } from '../middleware/auth.js';
import { parseProductCsv, productsToCsv } from '../lib/product-csv.js';

export const sellerRoutes = new Hono<AppEnv>();

function assertUuidParam(value: string, label: string): string {
  if (!isValidUuid(value)) {
    throw new ApiError(400, 'INVALID_ID', `Invalid ${label} ID`);
  }
  return value;
}

// ---------------------------------------------------------------------------
// Seller list pagination (PRD §5.3-3: "Paginate all list/search/feed endpoints
// (never return unbounded table dumps)").
//
// Every seller dashboard list is capped server-side and exposes an opaque
// keyset cursor via the envelope `meta` so clients can page with "Load more".
// Keyset (not offset) so rows inserted while paging never shift the window:
// lists are ordered (created_at DESC, id DESC) and the cursor carries the
// last row's (created_at, id); the next page filter is
//   created_at < cursor.createdAt
//   OR (created_at = cursor.createdAt AND id < cursor.id).
// The response body stays a plain array — existing web/mobile consumers keep
// working unchanged — and the cursor/limit/hasMore travel in `meta` only.
// ---------------------------------------------------------------------------

const SELLER_MAX_LIST_LIMIT = 100;

export interface SellerKeysetCursor {
  createdAt: string;
  id: string;
}

export interface SellerListMeta {
  limit: number;
  hasMore: boolean;
  nextCursor: string | null;
}

export function encodeSellerKeysetCursor(row: { created_at: string | null; id: string }): string {
  return btoa(JSON.stringify({ createdAt: row.created_at ?? '', id: row.id }));
}

export function decodeSellerKeysetCursor(raw: string | undefined): SellerKeysetCursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(atob(raw)) as { createdAt?: unknown; id?: unknown };
    if (typeof parsed.createdAt !== 'string' || typeof parsed.id !== 'string' || !parsed.createdAt || !parsed.id) {
      return null;
    }
    // Defense-in-depth (PR #356 review): the cursor is unsigned
    // client-controlled input that sellerKeysetFilter() interpolates into a
    // PostgREST or= string. Only an ISO-8601 timestamp and a UUID can ever
    // legitimately appear there (both are emitted by encodeSellerKeysetCursor
    // straight from DB rows); anything else — including forged values carrying
    // commas, parens or operator syntax — is treated as malformed and degrades
    // to page 1, exactly like other unparseable cursors, so the filter shape
    // can never be re-written by the client.
    if (!isIso8601Timestamp(parsed.createdAt) || !isUuid(parsed.id)) {
      return null;
    }
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch {
    // Malformed/tampered cursor: degrade to serving the first page rather than
    // erroring the whole dashboard.
    return null;
  }
}

/** Strict ISO-8601 timestamp shape (T separator, optional fraction, Z or offset). */
function isIso8601Timestamp(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}[Tt]\d{2}:\d{2}:\d{2}(\.\d+)?([Zz]|[+-]\d{2}:?\d{2})$/.test(value)) {
    return false;
  }
  // Shape-valid but calendar-invalid strings (2026-99-99T99:99:99Z) must also
  // fall back; Date.parse rejects those in every JS engine we target.
  return !Number.isNaN(Date.parse(value));
}

/** Canonical UUID (any case) — row ids are always UUIDs in this schema. */
function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function parseSellerListQuery(c: { req: { query: (name: string) => string | undefined } }, defaultLimit: number) {
  const rawLimit = Number(c.req.query('limit') ?? '');
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(Math.floor(rawLimit), SELLER_MAX_LIST_LIMIT)
      : defaultLimit;
  return { limit, cursor: decodeSellerKeysetCursor(c.req.query('cursor')) };
}

/** PostgREST `or=` filter string matching rows strictly after the cursor. */
export function sellerKeysetFilter(cursor: SellerKeysetCursor): string {
  return `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`;
}

/** Slice a fetched limit+1 page and build the envelope meta. */
export function buildSellerListMeta<T extends { created_at: string | null; id: string }>(
  rows: T[],
  limit: number
): { items: T[]; meta: SellerListMeta } {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  return {
    items,
    meta: {
      limit,
      hasMore,
      nextCursor: hasMore && last ? encodeSellerKeysetCursor(last) : null,
    },
  };
}

// Create a new store (any signed-in user becomes a seller and can create multiple stores)
sellerRoutes.post('/stores', requireAuth, async (c) => {
  const user = c.get('user')!;
  const body = await parseJsonBody(c, CreateStoreSchema);
  const admin = createAdminClient(c.env);

  const { data: existingSlug } = await admin
    .from('stores')
    .select('id')
    .eq('slug', body.slug)
    .maybeSingle();
  if (existingSlug) {
    throw new ApiError(409, 'SLUG_TAKEN', `Store slug "${body.slug}" is already taken`);
  }

  if (user.role === 'customer') {
    await admin.from('profiles').update({ role: 'seller' }).eq('id', user.id);
  }

  const { data: store, error } = await admin
    .from('stores')
    .insert({
      owner_id: user.id,
      name: body.name,
      slug: body.slug,
      tagline: body.tagline,
      description: body.description,
      category_id: body.categoryId,
      subcategory_id: body.subcategoryId,
      logo_url: body.logoUrl ?? null,
      cover_url: body.coverUrl ?? null,
      currency: body.currency,
      status: 'active',
      seo_title: body.name,
      seo_description: body.tagline || body.description.slice(0, 155),
      og_image_url: body.coverUrl ?? null,
    })
    .select('*')
    .single();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  const defaultAst = createDefaultAst({
    storeName: body.name,
    tagline: body.tagline,
    templateId: body.templateId,
    heroImageUrl: body.coverUrl,
  });

  const [{ data: website }] = await Promise.all([
    admin
      .from('store_websites')
      .insert({
        store_id: store.id,
        template_id: body.templateId,
        draft_ast: defaultAst,
        published_ast: defaultAst,
        published_at: new Date().toISOString(),
        version: 1,
      })
      .select('*')
      .single(),
    admin.from('store_ai_configs').insert({
      store_id: store.id,
      enabled: true,
      persona_name: `${body.name} Concierge`,
      tone: 'warm, helpful, concise',
      system_rules: `You represent ${body.name}. Answer accurately from catalog, policies, and customer orders.`,
    }),
    admin.from('shipping_profiles').insert({
      store_id: store.id,
      name: 'Standard Shipping',
      region: 'GLOBAL',
      flat_rate_cents: 795,
      free_shipping_threshold_cents: 7500,
      local_pickup_enabled: true,
      estimated_days: '3-5 business days',
      tax_rate_bps: 0,
      is_default: true,
    }),
  ]);

  return jsonOk(
    c,
    {
      store: mapStoreRow(store),
      website: website ? mapWebsiteRow(website) : null,
      shareUrl: `/store/${store.slug}`,
    },
    201
  );
});

sellerRoutes.get('/seller/stores', requireAuth, async (c) => {
  const userId = c.get('userId')!;
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('stores')
    .select('*')
    .eq('owner_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, (data ?? []).map(mapStoreRow));
});

sellerRoutes.patch('/seller/stores/:storeId', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const existing = await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, UpdateStoreSchema);
  const nextCat = body.categoryId ?? existing.category_id;
  const nextSub = body.subcategoryId ?? existing.subcategory_id;
  if (!isValidCategoryPair(nextCat, nextSub)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid categoryId and subcategoryId combination');
  }

  // Reopen path (inverse of DELETE /seller/stores/:storeId): a closed store is
  // `draft`, so only that state may transition to `active`. An admin-suspended
  // store can never be reactivated self-serve. Re-opening on an active store is
  // an idempotent no-op.
  let reopenProducts = false;
  if (body.status !== undefined) {
    if (existing.status === 'suspended') {
      throw new ApiError(
        403,
        'STORE_SUSPENDED',
        'Suspended stores cannot be reactivated by the seller; contact support'
      );
    }
    if (existing.status === 'draft') {
      reopenProducts = true;
    }
  }

  const updates: Record<string, unknown> = {};
  if (body.name !== undefined) updates.name = body.name;
  if (body.tagline !== undefined) updates.tagline = body.tagline;
  if (body.description !== undefined) updates.description = body.description;
  if (body.categoryId !== undefined) updates.category_id = body.categoryId;
  if (body.subcategoryId !== undefined) updates.subcategory_id = body.subcategoryId;
  if (body.logoUrl !== undefined) updates.logo_url = body.logoUrl;
  if (body.coverUrl !== undefined) updates.cover_url = body.coverUrl;
  if (body.currency !== undefined) updates.currency = body.currency;
  if (body.seoTitle !== undefined) updates.seo_title = body.seoTitle;
  if (body.seoDescription !== undefined) updates.seo_description = body.seoDescription;
  if (body.ogImageUrl !== undefined) updates.og_image_url = body.ogImageUrl;
  // Contact channels: null clears (the storefront button disappears — honest
  // absence, never a fabricated channel).
  if (body.whatsappPhone !== undefined) updates.whatsapp_phone = body.whatsappPhone;
  if (body.messengerUsername !== undefined) updates.messenger_username = body.messengerUsername;
  // Business info block: null clears (the footer block disappears — same
  // honest-absence rule). Shapes were validated by UpdateStoreSchema.
  if (body.addressText !== undefined) updates.address_text = body.addressText;
  if (body.phone !== undefined) updates.phone = body.phone;
  if (body.openingHours !== undefined) updates.opening_hours = body.openingHours;
  if (body.socialLinks !== undefined) updates.social_links = body.socialLinks;
  // Map coordinates (migration 2024): null clears; the storefront embed and
  // the JSON-LD geo node render only when BOTH are set.
  if (body.addressLat !== undefined) updates.address_lat = body.addressLat;
  if (body.addressLng !== undefined) updates.address_lng = body.addressLng;
  if (reopenProducts) updates.status = 'active';

  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('stores')
    .update(updates)
    .eq('id', storeId)
    .select('*')
    .single();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  // Mirror the close behavior: DELETE archives every product, so reopening
  // restores exactly the archived ones (archived -> active). Products the
  // seller kept in `draft` before closing cannot be distinguished after the
  // close overwrote their state, so un-archiving targets only `archived` rows.
  if (reopenProducts) {
    const { error: unarchiveError } = await admin
      .from('products')
      .update({ status: 'active' })
      .eq('store_id', storeId)
      .eq('status', 'archived');
    if (unarchiveError) throw new ApiError(500, 'DB_ERROR', unarchiveError.message);
  }

  return jsonOk(c, mapStoreRow(data));
});

sellerRoutes.delete('/seller/stores/:storeId', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const { error: productsError } = await admin
    .from('products')
    .update({ status: 'archived' })
    .eq('store_id', storeId);
  if (productsError) throw new ApiError(500, 'DB_ERROR', productsError.message);
  const { data, error } = await admin
    .from('stores')
    .update({ status: 'draft', is_featured: false })
    .eq('id', storeId)
    .select('*')
    .single();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, { store: mapStoreRow(data), archived: true });
});

sellerRoutes.get('/seller/stores/:storeId/overview', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const store = await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();

  const [
    { data: orders },
    { count: productsCount },
    { count: chatsEscalatedCount },
    { count: abandonedCartsCount },
    { count: leadsCount },
    { data: recentVisitorEvents },
    { data: website },
  ] = await Promise.all([
    admin
      .from('orders')
      .select('id, order_number, status, total_cents, created_at, order_items(*)')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .limit(20),
    admin.from('products').select('id', { count: 'exact', head: true }).eq('store_id', storeId).eq('status', 'active'),
    admin
      .from('chat_conversations')
      .select('id', { count: 'exact', head: true })
      .eq('store_id', storeId)
      .in('mode', ['escalated', 'human']),
    admin
      .from('cart_items')
      .select('cart_id', { count: 'exact', head: true })
      .eq('store_id', storeId),
    admin
      .from('lead_submissions')
      .select('id', { count: 'exact', head: true })
      .eq('store_id', storeId)
      .eq('status', 'new'),
    admin
      .from('store_analytics_events')
      .select('session_id')
      .eq('store_id', storeId)
      .gte('created_at', fifteenMinsAgo),
    admin.from('store_websites').select('published_at, template_id').eq('store_id', storeId).maybeSingle(),
  ]);

  const orderRows = orders ?? [];
  const totalRevenueCents = orderRows
    .filter((o) => o.status !== 'cancelled' && o.status !== 'refunded')
    .reduce((sum, o) => sum + Number(o.total_cents ?? 0), 0);
  const liveVisitors = new Set((recentVisitorEvents ?? []).map((e) => e.session_id)).size;

  return jsonOk(c, {
    store: mapStoreRow(store),
    kpis: {
      totalRevenueCents,
      ordersCount: orderRows.length,
      activeProductsCount: productsCount ?? 0,
      escalatedChatsCount: chatsEscalatedCount ?? 0,
      abandonedItemsCount: abandonedCartsCount ?? 0,
      newLeadsCount: leadsCount ?? 0,
      liveVisitors,
    },
    setupChecklist: {
      hasProducts: (productsCount ?? 0) > 0,
      hasPublishedWebsite: Boolean(website?.published_at),
      hasBranding: Boolean(store.logo_url || store.cover_url),
      templateId: website?.template_id ?? 'minimal-editorial',
    },
    recentOrders: orderRows.slice(0, 8).map((o) => mapOrderRow(o, o.order_items ?? [])),
  });
});

// Products CRUD + Variants
sellerRoutes.get('/seller/stores/:storeId/products', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const { limit, cursor } = parseSellerListQuery(c, 50);
  let query = admin
    .from('products')
    .select('*, product_variants(*)')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1);
  if (cursor) {
    // Keyset continuation (see pagination block above for the why).
    query = query.or(sellerKeysetFilter(cursor));
  }
  const { data, error } = await query;
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  const { items, meta } = buildSellerListMeta(data ?? [], limit);
  return jsonOk(c, items.map((p) => mapProductRow(p)), 200, meta);
});

sellerRoutes.post('/seller/stores/:storeId/products', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, CreateProductSchema);
  const admin = createAdminClient(c.env);

  const { data: product, error } = await admin
    .from('products')
    .insert({
      store_id: storeId,
      title: body.title,
      slug: body.slug,
      subtitle: body.subtitle,
      description: body.description,
      brand: body.brand,
      fulfillment_type: body.fulfillmentType,
      category_id: body.categoryId,
      subcategory_id: body.subcategoryId,
      price_cents: body.priceCents,
      compare_at_price_cents: body.compareAtPriceCents ?? null,
      cost_cents: body.costCents ?? null,
      sku: body.sku ?? null,
      stock_qty: body.stockQty,
      track_inventory: body.trackInventory,
      digital_file_url: body.digitalFileUrl ?? null,
      service_duration_mins: body.serviceDurationMins ?? null,
      service_slots: body.serviceSlots,
      wholesale_tiers: body.wholesaleTiers,
      images: body.images,
      specs: body.specs,
      size_guide: body.sizeGuide ?? null,
      tags: body.tags,
      status: body.status,
    })
    .select('*')
    .single();
  if (error) throw new ApiError(400, 'DB_ERROR', error.message);

  let variants: Record<string, unknown>[] = [];
  if (body.variants.length > 0) {
    const { data: insertedVars, error: vErr } = await admin
      .from('product_variants')
      .insert(
        body.variants.map((v) => ({
          product_id: product.id,
          title: v.title,
          sku: v.sku ?? null,
          price_cents: v.priceCents,
          stock_qty: v.stockQty,
          options: v.options,
          image_url: v.imageUrl ?? null,
          is_default: v.isDefault,
        }))
      )
      .select('*');
    if (vErr) throw new ApiError(400, 'DB_ERROR', vErr.message);
    variants = insertedVars ?? [];
  }

  return jsonOk(c, mapProductRow(product, { variants }), 201);
});

sellerRoutes.patch('/seller/stores/:storeId/products/:productId', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const productId = assertUuidParam(c.req.param('productId'), 'product');
  await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, UpdateProductSchema);
  const admin = createAdminClient(c.env);

  const updates: Record<string, unknown> = {};
  if (body.title !== undefined) updates.title = body.title;
  if (body.slug !== undefined) updates.slug = body.slug;
  if (body.subtitle !== undefined) updates.subtitle = body.subtitle;
  if (body.description !== undefined) updates.description = body.description;
  if (body.brand !== undefined) updates.brand = body.brand;
  if (body.fulfillmentType !== undefined) updates.fulfillment_type = body.fulfillmentType;
  if (body.categoryId !== undefined) updates.category_id = body.categoryId;
  if (body.subcategoryId !== undefined) updates.subcategory_id = body.subcategoryId;
  if (body.priceCents !== undefined) updates.price_cents = body.priceCents;
  if (body.compareAtPriceCents !== undefined) updates.compare_at_price_cents = body.compareAtPriceCents;
  if (body.costCents !== undefined) updates.cost_cents = body.costCents;
  if (body.sku !== undefined) updates.sku = body.sku;
  if (body.stockQty !== undefined) updates.stock_qty = body.stockQty;
  if (body.trackInventory !== undefined) updates.track_inventory = body.trackInventory;
  if (body.digitalFileUrl !== undefined) updates.digital_file_url = body.digitalFileUrl;
  if (body.serviceDurationMins !== undefined) updates.service_duration_mins = body.serviceDurationMins;
  if (body.serviceSlots !== undefined) updates.service_slots = body.serviceSlots;
  if (body.wholesaleTiers !== undefined) updates.wholesale_tiers = body.wholesaleTiers;
  if (body.images !== undefined) updates.images = body.images;
  if (body.specs !== undefined) updates.specs = body.specs;
  if (body.sizeGuide !== undefined) updates.size_guide = body.sizeGuide;
  if (body.tags !== undefined) updates.tags = body.tags;
  if (body.status !== undefined) updates.status = body.status;

  const { data: product, error } = await admin
    .from('products')
    .update(updates)
    .eq('id', productId)
    .eq('store_id', storeId)
    .select('*')
    .maybeSingle();
  if (error) throw new ApiError(400, 'DB_ERROR', error.message);
  if (!product) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found');

  if (body.variants) {
    await admin.from('product_variants').delete().eq('product_id', productId);
    if (body.variants.length > 0) {
      await admin.from('product_variants').insert(
        body.variants.map((v) => ({
          product_id: productId,
          title: v.title,
          sku: v.sku ?? null,
          price_cents: v.priceCents,
          stock_qty: v.stockQty,
          options: v.options,
          image_url: v.imageUrl ?? null,
          is_default: v.isDefault,
        }))
      );
    }
  }

  const { data: variants } = await admin.from('product_variants').select('*').eq('product_id', productId);
  return jsonOk(c, mapProductRow(product, { variants: variants ?? [] }));
});

// Safe delete: the default DELETE ARCHIVES the product
// (status='archived') instead of destroying it — restore is a PATCH of
// status; permanent removal is a deliberate second call with ?purge=true
// that only works on an already-archived product. Two steps means one click
// or one API call can never irreversibly destroy catalog data (and never
// cascades cart_items of a live product, since purge requires archive first).
sellerRoutes.delete('/seller/stores/:storeId/products/:productId', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const productId = assertUuidParam(c.req.param('productId'), 'product');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);

  if (c.req.query('purge') === 'true') {
    const { data: existing, error: fetchErr } = await admin
      .from('products')
      .select('id, status')
      .eq('id', productId)
      .eq('store_id', storeId)
      .maybeSingle();
    if (fetchErr) throw new ApiError(500, 'DB_ERROR', fetchErr.message);
    if (!existing) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
    if (existing.status !== 'archived') {
      throw new ApiError(
        409,
        'ARCHIVE_FIRST',
        'Archive the product first, then permanently delete it'
      );
    }
    const { data: deleted, error } = await admin
      .from('products')
      .delete()
      .eq('id', productId)
      .eq('store_id', storeId)
      .select('id')
      .maybeSingle();
    if (error) throw new ApiError(500, 'DB_ERROR', error.message);
    if (!deleted) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
    return jsonOk(c, { purged: true, id: productId });
  }

  const { data: archived, error } = await admin
    .from('products')
    .update({ status: 'archived' })
    .eq('id', productId)
    .eq('store_id', storeId)
    .select('id, status')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!archived) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
  return jsonOk(c, { archived: true, id: productId });
});

// Bulk status changes. One store-scoped UPDATE + per-item report:
// ids that belong to another store (or do not exist) simply do not match the
// WHERE clause and are reported as notFound — cross-tenant ids can never be
// touched. Rows already in the target status are re-set to the same value and
// reported ok (idempotent). Batch purge is intentionally not supported.
sellerRoutes.post('/seller/stores/:storeId/products/batch-status', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, BatchProductStatusSchema);
  const targetStatus = body.action === 'activate' ? 'active' : body.action === 'archive' ? 'archived' : 'draft';

  const admin = createAdminClient(c.env);
  const { data: updated, error } = await admin
    .from('products')
    .update({ status: targetStatus })
    .eq('store_id', storeId)
    .in('id', body.productIds)
    .select('id');
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  const updatedIds = new Set((updated ?? []).map((row) => String(row.id)));
  const results = body.productIds.map((id) =>
    updatedIds.has(id) ? { productId: id, ok: true } : { productId: id, ok: false, reason: 'NOT_FOUND_OR_NOT_OWNED' }
  );
  return jsonOk(c, {
    results,
    updated: updatedIds.size,
    notFound: body.productIds.length - updatedIds.size,
  });
});

// Collections
sellerRoutes.get('/seller/stores/:storeId/collections', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('collections')
    .select('*, collection_products(product_id, sort_order)')
    .eq('store_id', storeId)
    .order('sort_order', { ascending: true });
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, data ?? []);
});

sellerRoutes.post('/seller/stores/:storeId/collections', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, CreateCollectionSchema);
  const admin = createAdminClient(c.env);
  const { data: col, error } = await admin
    .from('collections')
    .insert({
      store_id: storeId,
      title: body.title,
      slug: body.slug,
      description: body.description,
      image_url: body.imageUrl ?? null,
      is_published: body.isPublished,
    })
    .select('*')
    .single();
  if (error) throw new ApiError(400, 'DB_ERROR', error.message);

  if (body.productIds.length > 0) {
    await admin.from('collection_products').insert(
      body.productIds.map((pid, idx) => ({ collection_id: col.id, product_id: pid, sort_order: idx }))
    );
  }
  return jsonOk(c, col, 201);
});

sellerRoutes.patch('/seller/stores/:storeId/collections/:collectionId', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const collectionId = assertUuidParam(c.req.param('collectionId'), 'collection');
  await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, CreateCollectionSchema.partial());
  const admin = createAdminClient(c.env);

  const updates: Record<string, unknown> = {};
  if (body.title !== undefined) updates.title = body.title;
  if (body.slug !== undefined) updates.slug = body.slug;
  if (body.description !== undefined) updates.description = body.description;
  if (body.imageUrl !== undefined) updates.image_url = body.imageUrl;
  if (body.isPublished !== undefined) updates.is_published = body.isPublished;

  const { data: col, error } = await admin
    .from('collections')
    .update(updates)
    .eq('id', collectionId)
    .eq('store_id', storeId)
    .select('*')
    .maybeSingle();
  if (error) throw new ApiError(400, 'DB_ERROR', error.message);
  if (!col) throw new ApiError(404, 'COLLECTION_NOT_FOUND', 'Collection not found');

  if (body.productIds) {
    await admin.from('collection_products').delete().eq('collection_id', collectionId);
    if (body.productIds.length > 0) {
      await admin.from('collection_products').insert(
        body.productIds.map((pid, idx) => ({ collection_id: collectionId, product_id: pid, sort_order: idx }))
      );
    }
  }
  return jsonOk(c, col);
});

sellerRoutes.delete('/seller/stores/:storeId/collections/:collectionId', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const collectionId = assertUuidParam(c.req.param('collectionId'), 'collection');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const { data: deleted, error } = await admin
    .from('collections')
    .delete()
    .eq('id', collectionId)
    .eq('store_id', storeId)
    .select('id')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!deleted) throw new ApiError(404, 'COLLECTION_NOT_FOUND', 'Collection not found');
  return jsonOk(c, { deleted: true });
});

// Orders, Returns, Quotes, Abandoned Carts
sellerRoutes.get('/seller/stores/:storeId/orders', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const { limit, cursor } = parseSellerListQuery(c, 100);
  let query = admin
    .from('orders')
    .select('*, order_items(*)')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1);
  if (cursor) {
    query = query.or(sellerKeysetFilter(cursor));
  }
  const { data, error } = await query;
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  const { items, meta } = buildSellerListMeta(data ?? [], limit);
  return jsonOk(c, items.map((o) => mapOrderRow(o, o.order_items ?? [])), 200, meta);
});

sellerRoutes.patch('/seller/stores/:storeId/orders/:orderId/status', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const orderId = assertUuidParam(c.req.param('orderId'), 'order');
  const store = await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, UpdateOrderStatusSchema);
  const admin = createAdminClient(c.env);

  const { data: existing, error: fetchErr } = await admin
    .from('orders')
    .select('id, status, payment_status, discount_code')
    .eq('id', orderId)
    .eq('store_id', storeId)
    .maybeSingle();
  if (fetchErr) throw new ApiError(500, 'DB_ERROR', fetchErr.message);
  if (!existing) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found');

  if (!isSellerOrderTransitionAllowed(String(existing.status), body.status)) {
    throw new ApiError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Orders with status "${existing.status}" can no longer be changed`
    );
  }

  const updates: Record<string, unknown> = { status: body.status };
  if (body.trackingNumber !== undefined) updates.tracking_number = body.trackingNumber;
  if (body.status === 'cancelled' && existing.payment_status === 'paid') {
    updates.payment_status = 'refunded';
  }

  const { data: order, error } = await admin
    .from('orders')
    .update(updates)
    .eq('id', orderId)
    .eq('store_id', storeId)
    .eq('status', existing.status)
    .select('*, order_items(*)')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!order) {
    throw new ApiError(409, 'INVALID_STATUS_TRANSITION', 'Order status was updated concurrently; please refresh');
  }

  if (body.status === 'cancelled') {
    const items = Array.isArray(order.order_items) ? order.order_items : [];
    await restockPhysicalItems(admin, items, {
      source: 'seller_cancel',
      orderId,
      storeId,
      actorId: c.get('userId')!,
      storeOwnerUserId: store.owner_id,
    });
    if (existing.discount_code) {
      const { data: discount } = await admin
        .from('discounts')
        .select('id, used_count')
        .eq('store_id', storeId)
        .eq('code', existing.discount_code)
        .maybeSingle();
      if (discount) {
        await admin
          .from('discounts')
          .update({ used_count: Math.max(0, Number(discount.used_count ?? 0) - 1) })
          .eq('id', discount.id);
      }
    }
  }

  await createNotificationWithPush(admin, {
    userId: String(order.customer_id),
    storeId,
    type: 'order_status_updated',
    title: `Order ${order.order_number} is now ${body.status}`,
    body: `${store.name} updated your order status to ${body.status}.`,
    link: `/orders/${order.id}`,
    metadata: { orderId: order.id, status: body.status },
  });

  return jsonOk(c, mapOrderRow(order, order.order_items ?? []));
});

sellerRoutes.get('/seller/stores/:storeId/returns', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('order_returns')
    .select('*, orders(order_number, total_cents)')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false });
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, data ?? []);
});

sellerRoutes.patch('/seller/stores/:storeId/returns/:returnId', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const returnId = assertUuidParam(c.req.param('returnId'), 'return');
  const returnStore = await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, ResolveReturnRequestSchema);
  const admin = createAdminClient(c.env);

  const { data: existingRet, error: fetchErr } = await admin
    .from('order_returns')
    .select('id, status')
    .eq('id', returnId)
    .eq('store_id', storeId)
    .maybeSingle();
  if (fetchErr) throw new ApiError(500, 'DB_ERROR', fetchErr.message);
  if (!existingRet) throw new ApiError(404, 'RETURN_NOT_FOUND', 'Return request not found');

  if (!isReturnTransitionAllowed(String(existingRet.status), body.status)) {
    throw new ApiError(
      409,
      'RETURN_ALREADY_RESOLVED',
      `Return request in "${existingRet.status}" state cannot transition to "${body.status}"`
    );
  }

  const { data: ret, error } = await admin
    .from('order_returns')
    .update({ status: body.status, seller_note: body.sellerNote ?? null })
    .eq('id', returnId)
    .eq('store_id', storeId)
    .eq('status', existingRet.status)
    .select('*')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!ret) throw new ApiError(409, 'RETURN_ALREADY_RESOLVED', 'Return request was updated concurrently');

  if (body.status === 'refunded') {
    const { data: refundedOrder } = await admin
      .from('orders')
      .update({ status: 'refunded', payment_status: 'refunded' })
      .eq('id', ret.order_id)
      .eq('store_id', storeId)
      .neq('status', 'refunded')
      .neq('status', 'cancelled')
      .select('id')
      .maybeSingle();
    if (refundedOrder) {
      // Only restore stock once per order transition into `refunded`, and
      // only for physical line items (SEC-10).
      const { data: returnedItems } = await admin
        .from('order_items')
        .select('product_id, variant_id, quantity, fulfillment_type')
        .eq('order_id', ret.order_id);
      await restockPhysicalItems(admin, returnedItems, {
        source: 'return_refund',
        orderId: ret.order_id,
        storeId,
        actorId: c.get('userId')!,
        storeOwnerUserId: returnStore.owner_id,
      });
    }
  } else if (body.status === 'rejected') {
    // A rejected request leaves the order in "return requested"; put it back to
    // the status it had before, unless another request is still open.
    const { count: openReturns } = await admin
      .from('order_returns')
      .select('id', { count: 'exact', head: true })
      .eq('order_id', ret.order_id)
      .in('status', ['requested', 'approved']);
    if ((openReturns ?? 0) === 0) {
      await admin
        .from('orders')
        .update({ status: statusAfterReturnRejection(ret.previous_order_status) })
        .eq('id', ret.order_id)
        .eq('status', 'refund_requested');
    }
  }
  await createNotificationWithPush(admin, {
    userId: String(ret.customer_id),
    storeId,
    type: 'return_updated',
    title: `Return request ${body.status}`,
    body: body.sellerNote || `Your return request was marked ${body.status}.`,
    link: `/orders/${ret.order_id}`,
  });

  return jsonOk(c, ret);
});

sellerRoutes.get('/seller/stores/:storeId/quotes', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  // Same server-side pagination as the other seller lists (PRD §5.3-3): the
  // quote history is unbounded by nature — a capped default page + keyset
  // cursor keeps the studio payload flat no matter how long the deal history
  // grows. Body shape is unchanged; the cursor rides in `meta`.
  const { limit, cursor } = parseSellerListQuery(c, 50);
  let query = admin
    .from('quote_requests')
    .select('*, products(title, slug)')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1);
  if (cursor) {
    query = query.or(sellerKeysetFilter(cursor));
  }
  const { data, error } = await query;
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  const { items, meta } = buildSellerListMeta(data ?? [], limit);
  return jsonOk(c, items, 200, meta);
});

sellerRoutes.patch('/seller/stores/:storeId/quotes/:quoteId', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const quoteId = assertUuidParam(c.req.param('quoteId'), 'quote');
  await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, RespondQuoteRequestSchema);
  const admin = createAdminClient(c.env);

  // Terminal states are buyer-owned: once the buyer accepted (or the quote
  // became an order), the recorded price and response are the deal's history
  // — a seller silently rewriting them would fabricate terms the buyer never
  // agreed to. Sellers act on pending/quoted/declined rows only; the guarded
  // UPDATE below also closes the changed-between-read-and-write race.
  const { data: current, error: readError } = await admin
    .from('quote_requests')
    .select('id, status')
    .eq('id', quoteId)
    .eq('store_id', storeId)
    .maybeSingle();
  if (readError) throw new ApiError(500, 'DB_ERROR', readError.message);
  if (!current) throw new ApiError(404, 'QUOTE_NOT_FOUND', 'Quote request not found');
  if (current.status === 'accepted') {
    throw new ApiError(
      409,
      'QUOTE_LOCKED',
      'The buyer already accepted this quote — the recorded price and response are locked'
    );
  }
  if (current.status === 'converted') {
    throw new ApiError(
      409,
      'QUOTE_LOCKED',
      'This quote became an order — its terms are locked'
    );
  }

  const { data: quote, error } = await admin
    .from('quote_requests')
    .update({
      status: body.status,
      quoted_unit_cents: body.quotedUnitCents ?? null,
      seller_response: body.sellerResponse ?? null,
    })
    .eq('id', quoteId)
    .eq('store_id', storeId)
    // The atomic terminal guard: only seller-actionable rows can change.
    .in('status', ['pending', 'quoted', 'declined'])
    .select('*')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!quote) {
    throw new ApiError(409, 'QUOTE_LOCKED', 'This quote was accepted or converted before your response landed');
  }

  if (quote.customer_id) {
    await createNotificationWithPush(admin, {
      userId: String(quote.customer_id),
      storeId,
      type: 'quote_updated',
      title: `B2B Quote ${body.status}`,
      body: body.sellerResponse || `Seller responded to your quote request.`,
      // The response now has a dedicated home: /account/quotes shows the
      // quoted price, the seller response and the status. The product page
      // stays the submit surface and never rendered the response.
      link: '/account/quotes',
    });
  }
  return jsonOk(c, quote);
});

sellerRoutes.get('/seller/stores/:storeId/posts', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  // Canonical seller pagination trio (PRD §5.3-3), the #448 pattern: capped
  // default page + strict keyset cursor + limit+1 probe meta. The dashboard
  // lists drafts and published posts together, newest-first by creation.
  const { limit, cursor } = parseSellerListQuery(c, 50);
  let query = admin
    .from('store_posts')
    .select('*')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1);
  if (cursor) {
    query = query.or(sellerKeysetFilter(cursor));
  }
  const { data, error } = await query;
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  const { items, meta } = buildSellerListMeta(data ?? [], limit);
  return jsonOk(c, items, 200, meta);
});

sellerRoutes.post('/seller/stores/:storeId/posts', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, CreateStorePostSchema);
  const admin = createAdminClient(c.env);

  // sanitizeText is the ARCH-02 boundary: posts render as plain-text
  // paragraphs, so tags stripped here mean the storefront XSS surface is the
  // empty set. A title sanitized to whitespace is a 400, not a silent row.
  const title = sanitizeText(body.title, 120);
  if (!title) throw new ApiError(400, 'VALIDATION_ERROR', 'Post title is required');
  const excerpt = sanitizeText(body.excerpt ?? '', 300);
  const postBody = sanitizeText(body.body, 20000);
  if (!postBody) throw new ApiError(400, 'VALIDATION_ERROR', 'Post body is required');
  const slug = body.slug ?? slugifyStorePostTitle(title);

  const { data: existing } = await admin
    .from('store_posts')
    .select('id')
    .eq('store_id', storeId)
    .eq('slug', slug)
    .maybeSingle();
  if (existing) {
    throw new ApiError(409, 'POST_SLUG_TAKEN', `Post slug "${slug}" is already used in this store`);
  }

  const { data, error } = await admin
    .from('store_posts')
    .insert({
      store_id: storeId,
      slug,
      title,
      excerpt,
      body: postBody,
      cover_url: body.coverUrl ?? null,
      // published_at is set on the FIRST publish only (migration 2026):
      // unpublish/republish never bumps the public feed date.
      status: body.status,
      published_at: body.status === 'published' ? new Date().toISOString() : null,
    })
    .select('*')
    .single();
  if (error) {
    // 23505 = unique_violation: the maybeSingle check above is not atomic;
    // the index is the true guard, same shape as the store-slug 409.
    if ((error as { code?: string }).code === '23505') {
      throw new ApiError(409, 'POST_SLUG_TAKEN', `Post slug "${slug}" is already used in this store`);
    }
    throw new ApiError(400, 'DB_ERROR', error.message);
  }
  return jsonOk(c, data, 201);
});

sellerRoutes.patch('/seller/stores/:storeId/posts/:postId', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const postId = assertUuidParam(c.req.param('postId'), 'post');
  await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, UpdateStorePostSchema);
  const admin = createAdminClient(c.env);

  const { data: current, error: readError } = await admin
    .from('store_posts')
    .select('id, slug, status, published_at')
    .eq('id', postId)
    .eq('store_id', storeId)
    .maybeSingle();
  if (readError) throw new ApiError(500, 'DB_ERROR', readError.message);
  if (!current) throw new ApiError(404, 'POST_NOT_FOUND', 'Post not found');

  const updates: Record<string, unknown> = {};
  if (body.title !== undefined) {
    const title = sanitizeText(body.title, 120);
    if (!title) throw new ApiError(400, 'VALIDATION_ERROR', 'Post title is required');
    updates.title = title;
  }
  if (body.slug !== undefined && body.slug !== current.slug) {
    const { data: slugTaken } = await admin
      .from('store_posts')
      .select('id')
      .eq('store_id', storeId)
      .eq('slug', body.slug)
      .neq('id', postId)
      .maybeSingle();
    if (slugTaken) {
      throw new ApiError(409, 'POST_SLUG_TAKEN', `Post slug "${body.slug}" is already used in this store`);
    }
    updates.slug = body.slug;
  }
  if (body.excerpt !== undefined) updates.excerpt = sanitizeText(body.excerpt ?? '', 300);
  if (body.body !== undefined) {
    const postBody = sanitizeText(body.body, 20000);
    if (!postBody) throw new ApiError(400, 'VALIDATION_ERROR', 'Post body is required');
    updates.body = postBody;
  }
  if (body.coverUrl !== undefined) updates.cover_url = body.coverUrl;
  if (body.status !== undefined) {
    updates.status = body.status;
    // First-publish stamp (migration 2026): published_at is set once and
    // kept across unpublish/republish so datePublished never jumps.
    if (body.status === 'published' && !current.published_at) {
      updates.published_at = new Date().toISOString();
    }
  }

  const { data, error } = await admin
    .from('store_posts')
    .update(updates)
    .eq('id', postId)
    .eq('store_id', storeId)
    .select('*')
    .maybeSingle();
  if (error) {
    if ((error as { code?: string }).code === '23505') {
      throw new ApiError(409, 'POST_SLUG_TAKEN', 'Post slug is already used in this store');
    }
    throw new ApiError(400, 'DB_ERROR', error.message);
  }
  if (!data) throw new ApiError(404, 'POST_NOT_FOUND', 'Post not found');
  return jsonOk(c, data);
});

sellerRoutes.delete('/seller/stores/:storeId/posts/:postId', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const postId = assertUuidParam(c.req.param('postId'), 'post');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const { data: deleted, error } = await admin
    .from('store_posts')
    .delete()
    .eq('id', postId)
    .eq('store_id', storeId)
    .select('id')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!deleted) throw new ApiError(404, 'POST_NOT_FOUND', 'Post not found');
  return jsonOk(c, { deleted: true });
});

sellerRoutes.get('/seller/stores/:storeId/abandoned-carts', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const { limit, cursor } = parseSellerListQuery(c, 50);
  let query = admin
    .from('cart_items')
    .select('id, cart_id, quantity, created_at, products(id, title, price_cents, images), carts(id, user_id, guest_token, nudge_discount_code, profiles(email, full_name))')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1);
  if (cursor) {
    query = query.or(sellerKeysetFilter(cursor));
  }
  const { data, error } = await query;
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  const { items, meta } = buildSellerListMeta(data ?? [], limit);
  return jsonOk(c, items, 200, meta);
});

sellerRoutes.post('/seller/stores/:storeId/abandoned-carts/:cartId/nudge', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const cartId = assertUuidParam(c.req.param('cartId'), 'cart');
  const store = await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, z.object({ discountCode: z.string().max(32).optional(), message: z.string().max(300).optional() }));
  const admin = createAdminClient(c.env);

  const { data: storeCartItem } = await admin
    .from('cart_items')
    .select('id')
    .eq('cart_id', cartId)
    .eq('store_id', storeId)
    .limit(1)
    .maybeSingle();
  if (!storeCartItem) {
    throw new ApiError(404, 'CART_NOT_FOUND', 'No abandoned cart items found for this store');
  }

  const { data: cart } = await admin
    .from('carts')
    .update({ nudge_discount_code: body.discountCode ?? null })
    .eq('id', cartId)
    .select('*')
    .maybeSingle();
  if (!cart) throw new ApiError(404, 'CART_NOT_FOUND', 'Cart not found');

  if (cart.user_id) {
    await createNotificationWithPush(admin, {
      userId: String(cart.user_id),
      storeId,
      type: 'abandoned_cart_nudge',
      title: `${store.name} sent you a cart reminder`,
      body: body.discountCode
        ? `${body.message || 'Complete your order'} with promo code ${body.discountCode}`
        : body.message || 'Items in your cart are waiting for you!',
      link: '/cart',
    });
  }
  return jsonOk(c, { nudged: true, cartId, discountCode: body.discountCode ?? null });
});

// Customers & Leads
sellerRoutes.get('/seller/stores/:storeId/customers', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const { limit } = parseSellerListQuery(c, 50);

  // Two independent lists share this endpoint, so they get two independent
  // cursors. Customers are an aggregate over the store's full order history
  // (lifetime totals must stay correct), so the aggregation reads all rows
  // server-side and the RESPONSE list is paginated afterwards — an opaque
  // offset cursor is honest for that aggregate window. Leads are a plain
  // table dump and take the standard keyset cursor like the other lists.
  // NOTE: a SQL-side aggregate RPC (customers + leads paged at the DB level)
  // is the follow-up for very large stores.
  const customersOffset = (() => {
    const raw = c.req.query('customersCursor');
    if (!raw) return 0;
    try {
      const parsed = JSON.parse(atob(raw)) as { offset?: unknown };
      return typeof parsed.offset === 'number' && parsed.offset > 0 ? Math.floor(parsed.offset) : 0;
    } catch {
      return 0;
    }
  })();
  const leadsCursor = decodeSellerKeysetCursor(c.req.query('leadsCursor'));

  let leadsQuery = admin
    .from('lead_submissions')
    .select('*')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1);
  if (leadsCursor) {
    leadsQuery = leadsQuery.or(sellerKeysetFilter(leadsCursor));
  }

  const [{ data: orders }, { data: leads }] = await Promise.all([
    admin
      .from('orders')
      .select('customer_id, status, total_cents, created_at, profiles(id, email, full_name, phone)')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false }),
    leadsQuery,
  ]);

  const customers = aggregateStoreCustomers(orders ?? []);
  const leadsRows = leads ?? [];
  const leadsHasMore = leadsRows.length > limit;
  const leadsItems = leadsHasMore ? leadsRows.slice(0, limit) : leadsRows;
  const leadsLast = leadsItems[leadsItems.length - 1];

  const customersWindow = customers.slice(customersOffset, customersOffset + limit + 1);
  const customersHasMore = customersWindow.length > limit;
  const customersItems = customersHasMore ? customersWindow.slice(0, limit) : customersWindow;

  return jsonOk(
    c,
    { customers: customersItems, leads: leadsItems },
    200,
    {
      limit,
      hasMore: customersHasMore || leadsHasMore,
      customers: {
        hasMore: customersHasMore,
        nextCursor: customersHasMore
          ? btoa(JSON.stringify({ offset: customersOffset + limit }))
          : null,
      },
      leads: {
        hasMore: leadsHasMore,
        nextCursor: leadsHasMore && leadsLast ? encodeSellerKeysetCursor(leadsLast) : null,
      },
    }
  );
});

sellerRoutes.patch('/seller/stores/:storeId/leads/:leadId', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const leadId = assertUuidParam(c.req.param('leadId'), 'lead');
  await assertStoreOwner(c, storeId);
  // ARCH-05: the lead status enum is the shared SELLER_LEAD_STATUSES tuple
  // (packages/shared/src/lead-flow.ts) — same values the web CRM picker and
  // the mobile pipeline walk advance by construction.
  const body = await parseJsonBody(c, z.object({ status: z.enum(SELLER_LEAD_STATUSES) }));
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('lead_submissions')
    .update({ status: body.status })
    .eq('id', leadId)
    .eq('store_id', storeId)
    .select('*')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!data) throw new ApiError(404, 'LEAD_NOT_FOUND', 'Lead not found');
  return jsonOk(c, data);
});

// Seller Chats & Human Handoff
sellerRoutes.get('/seller/stores/:storeId/chats', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  // chat_conversations has TWO foreign keys to profiles (customer_id and
  // assigned_seller_id), so the embed MUST be disambiguated — the bare
  // `profiles(...)` form made PostgREST reject every request with
  // "more than one relationship was found" (500, dashboard Messages panel
  // dead on production, found 2026-12-06).
  const { data, error } = await admin
    .from('chat_conversations')
    .select('*, profiles!chat_conversations_customer_id_fkey(full_name, email), stores(name, slug)')
    .eq('store_id', storeId)
    .order('last_message_at', { ascending: false });
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, (data ?? []).map(mapChatConversationRow));
});

sellerRoutes.get('/seller/stores/:storeId/chats/:conversationId', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const conversationId = assertUuidParam(c.req.param('conversationId'), 'conversation');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);

  const { data: conv } = await admin
    .from('chat_conversations')
    .select('*, profiles!chat_conversations_customer_id_fkey(full_name, email), stores(name, slug)')
    .eq('id', conversationId)
    .eq('store_id', storeId)
    .maybeSingle();
  if (!conv) throw new ApiError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');

  await admin.from('chat_conversations').update({ unread_by_seller: 0 }).eq('id', conversationId);
  const { data: messages } = await admin
    .from('chat_messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });

  return jsonOk(c, {
    conversation: mapChatConversationRow(conv),
    messages: (messages ?? []).map(mapChatMessageRow),
  });
});

sellerRoutes.post('/seller/stores/:storeId/chats/:conversationId/takeover', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const conversationId = assertUuidParam(c.req.param('conversationId'), 'conversation');
  const userId = c.get('userId')!;
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);

  const { data: conv, error } = await admin
    .from('chat_conversations')
    .update({ mode: 'human', assigned_seller_id: userId, unread_by_seller: 0 })
    .eq('id', conversationId)
    .eq('store_id', storeId)
    .select('*, stores(name, slug)')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!conv) throw new ApiError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');

  await admin.from('chat_messages').insert({
    conversation_id: conversationId,
    sender_role: 'system',
    content: 'The store owner has joined this conversation.',
  });
  return jsonOk(c, mapChatConversationRow(conv));
});

sellerRoutes.post('/seller/stores/:storeId/chats/:conversationId/resume-ai', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const conversationId = assertUuidParam(c.req.param('conversationId'), 'conversation');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);

  const { data: conv, error } = await admin
    .from('chat_conversations')
    .update({ mode: 'ai', escalated_reason: null })
    .eq('id', conversationId)
    .eq('store_id', storeId)
    .select('*, stores(name, slug)')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!conv) throw new ApiError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');

  await admin.from('chat_messages').insert({
    conversation_id: conversationId,
    sender_role: 'system',
    content: 'Store AI assistant has resumed handling this chat.',
  });
  return jsonOk(c, mapChatConversationRow(conv));
});

sellerRoutes.post('/seller/stores/:storeId/chats/:conversationId/reply', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const conversationId = assertUuidParam(c.req.param('conversationId'), 'conversation');
  const userId = c.get('userId')!;
  const store = await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, z.object({ content: z.string().min(1).max(4000) }));
  const admin = createAdminClient(c.env);

  const { data: conv } = await admin
    .from('chat_conversations')
    .select('*')
    .eq('id', conversationId)
    .eq('store_id', storeId)
    .maybeSingle();
  if (!conv) throw new ApiError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');

  const { data: message, error } = await admin
    .from('chat_messages')
    .insert({
      conversation_id: conversationId,
      sender_id: userId,
      sender_role: 'seller',
      content: body.content,
    })
    .select('*')
    .single();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  await admin
    .from('chat_conversations')
    .update({
      mode: 'human',
      assigned_seller_id: userId,
      unread_by_seller: 0,
      unread_by_customer: Number(conv.unread_by_customer ?? 0) + 1,
      last_message_at: new Date().toISOString(),
    })
    .eq('id', conversationId);

  // Guest conversations have no customer_id; a notification row requires one.
  if (conv.customer_id) {
    await createNotificationWithPush(admin, {
      userId: String(conv.customer_id),
      storeId,
      type: 'seller_chat_reply',
      title: `Reply from ${store.name}`,
      body: body.content.slice(0, 140),
      link: `/store/${store.slug}?chat=open`,
    });
  }

  return jsonOk(c, mapChatMessageRow(message), 201);
});

// Discounts, Shipping, Contents, Q&A Answer, Media Upload, Analytics
sellerRoutes.get('/seller/stores/:storeId/discounts', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('discounts')
    .select('*')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false });
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, data ?? []);
});

sellerRoutes.post('/seller/stores/:storeId/discounts', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, CreateDiscountSchema);
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('discounts')
    .insert({
      store_id: storeId,
      code: body.code,
      description: body.description,
      type: body.type,
      value: body.value,
      min_order_cents: body.minOrderCents,
      max_uses: body.maxUses ?? null,
      expires_at: body.expiresAt ?? null,
      is_active: body.isActive,
    })
    .select('*')
    .single();
  if (error) throw new ApiError(400, 'DB_ERROR', error.message);
  return jsonOk(c, data, 201);
});

sellerRoutes.patch('/seller/stores/:storeId/discounts/:discountId', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const discountId = assertUuidParam(c.req.param('discountId'), 'discount');
  await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, UpdateDiscountSchema);
  const admin = createAdminClient(c.env);
  const updates: Record<string, unknown> = {};
  if (body.code !== undefined) updates.code = body.code;
  if (body.description !== undefined) updates.description = body.description;
  if (body.type !== undefined) updates.type = body.type;
  if (body.value !== undefined) updates.value = body.value;
  if (body.minOrderCents !== undefined) updates.min_order_cents = body.minOrderCents;
  if (body.maxUses !== undefined) updates.max_uses = body.maxUses;
  if (body.expiresAt !== undefined) updates.expires_at = body.expiresAt;
  if (body.isActive !== undefined) updates.is_active = body.isActive;

  const { data, error } = await admin
    .from('discounts')
    .update(updates)
    .eq('id', discountId)
    .eq('store_id', storeId)
    .select('*')
    .maybeSingle();
  if (error) throw new ApiError(400, 'DB_ERROR', error.message);
  if (!data) throw new ApiError(404, 'DISCOUNT_NOT_FOUND', 'Discount code not found');
  return jsonOk(c, data);
});

sellerRoutes.delete('/seller/stores/:storeId/discounts/:discountId', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const discountId = assertUuidParam(c.req.param('discountId'), 'discount');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const { data: deleted, error } = await admin
    .from('discounts')
    .delete()
    .eq('id', discountId)
    .eq('store_id', storeId)
    .select('id')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!deleted) throw new ApiError(404, 'DISCOUNT_NOT_FOUND', 'Discount code not found');
  return jsonOk(c, { deleted: true });
});

sellerRoutes.get('/seller/stores/:storeId/shipping', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('shipping_profiles')
    .select('*')
    .eq('store_id', storeId)
    .order('is_default', { ascending: false });
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, data ?? []);
});

sellerRoutes.put('/seller/stores/:storeId/shipping', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, UpsertShippingProfileSchema);
  const admin = createAdminClient(c.env);

  const { data: existing } = await admin
    .from('shipping_profiles')
    .select('id')
    .eq('store_id', storeId)
    .eq('is_default', true)
    .maybeSingle();

  if (existing) {
    const { data, error } = await admin
      .from('shipping_profiles')
      .update({
        name: body.name,
        region: body.region,
        flat_rate_cents: body.flatRateCents,
        free_shipping_threshold_cents: body.freeShippingThresholdCents ?? null,
        local_pickup_enabled: body.localPickupEnabled,
        estimated_days: body.estimatedDays,
        tax_rate_bps: body.taxRateBps,
      })
      .eq('id', existing.id)
      .select('*')
      .single();
    if (error) throw new ApiError(400, 'DB_ERROR', error.message);
    return jsonOk(c, data);
  }

  const { data, error } = await admin
    .from('shipping_profiles')
    .insert({
      store_id: storeId,
      name: body.name,
      region: body.region,
      flat_rate_cents: body.flatRateCents,
      free_shipping_threshold_cents: body.freeShippingThresholdCents ?? null,
      local_pickup_enabled: body.localPickupEnabled,
      estimated_days: body.estimatedDays,
      tax_rate_bps: body.taxRateBps,
      is_default: true,
    })
    .select('*')
    .single();
  if (error) throw new ApiError(400, 'DB_ERROR', error.message);
  return jsonOk(c, data);
});

sellerRoutes.get('/seller/stores/:storeId/contents', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('store_contents')
    .select('*')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false });
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, data ?? []);
});

sellerRoutes.post('/seller/stores/:storeId/contents', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, CreateStoreContentSchema);
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('store_contents')
    .insert({
      store_id: storeId,
      kind: body.kind,
      slug: body.slug ?? null,
      title: body.title,
      body: body.body,
      media_url: body.mediaUrl ?? null,
      mime_type: body.mimeType ?? null,
      is_published: body.isPublished,
    })
    .select('*')
    .single();
  if (error) throw new ApiError(400, 'DB_ERROR', error.message);
  return jsonOk(c, data, 201);
});

sellerRoutes.delete('/seller/stores/:storeId/contents/:contentId', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const contentId = assertUuidParam(c.req.param('contentId'), 'content');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const { data: deleted, error } = await admin
    .from('store_contents')
    .delete()
    .eq('id', contentId)
    .eq('store_id', storeId)
    .select('id')
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!deleted) throw new ApiError(404, 'CONTENT_NOT_FOUND', 'Content entry not found');
  return jsonOk(c, { deleted: true });
});

sellerRoutes.post('/seller/stores/:storeId/qna/:qnaId/answer', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  const qnaId = assertUuidParam(c.req.param('qnaId'), 'question');
  await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, AnswerQnaSchema);
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('product_qna')
    .update({
      answer: body.answer,
      answered_by: 'seller',
      answered_at: new Date().toISOString(),
    })
    .eq('id', qnaId)
    .eq('store_id', storeId)
    .select('*')
    .maybeSingle();
  if (error) throw new ApiError(400, 'DB_ERROR', error.message);
  if (!data) throw new ApiError(404, 'QNA_NOT_FOUND', 'Question not found');
  return jsonOk(c, data);
});

sellerRoutes.post('/seller/stores/:storeId/media', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(
    c,
    z.object({
      fileName: z.string().min(1).max(160),
      mimeType: z.string().min(3).max(80).default('image/png'),
      base64: z.string().min(8).max(8_000_000),
      bucket: z.enum(['store-assets', 'product-media']).default('store-assets'),
    })
  );

  if (!isAllowedMediaMimeType(body.mimeType)) {
    throw new ApiError(
      400,
      'UNSUPPORTED_MEDIA_TYPE',
      'Only PNG, JPEG, WebP, GIF, AVIF, and PDF media uploads are allowed.'
    );
  }
  const cleaned = body.base64.replace(/^data:[^;]+;base64,/, '');
  let binStr: string;
  try {
    binStr = atob(cleaned);
  } catch {
    throw new ApiError(400, 'INVALID_BASE64', 'Invalid base64 media payload.');
  }
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }

  // SEC-16: the MIME allowlist only validates the declared type — verify the
  // payload actually carries that file's magic-byte signature before it can
  // be stored and served from a public bucket URL.
  if (!verifyMediaMagicBytes(body.mimeType, bytes)) {
    throw new ApiError(
      400,
      'MEDIA_SIGNATURE_MISMATCH',
      'Media payload does not match its declared MIME type.'
    );
  }

  const safeName = body.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${storeId}/${Date.now()}-${safeName}`;
  const admin = createAdminClient(c.env);

  const { error: uploadErr } = await admin.storage
    .from(body.bucket)
    .upload(path, bytes, { contentType: body.mimeType, upsert: false });
  if (uploadErr) throw new ApiError(400, 'UPLOAD_ERROR', uploadErr.message);

  const { data: pub } = admin.storage.from(body.bucket).getPublicUrl(path);
  await admin.from('store_contents').insert({
    store_id: storeId,
    kind: 'media',
    title: safeName,
    body: '',
    media_url: pub.publicUrl,
    mime_type: body.mimeType,
    is_published: true,
  });

  return jsonOk(c, { url: pub.publicUrl, path, bucket: body.bucket }, 201);
});

sellerRoutes.get('/seller/stores/:storeId/analytics', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();

  const [{ data: orders }, { data: products }, { data: events }, { data: chats }] = await Promise.all([
    admin
      .from('orders')
      .select('id, status, total_cents, created_at')
      .eq('store_id', storeId)
      .gte('created_at', thirtyDaysAgo),
    admin
      .from('products')
      .select('id, title, slug, price_cents, sales_count, rating_avg')
      .eq('store_id', storeId)
      .order('sales_count', { ascending: false })
      .limit(10),
    admin
      .from('store_analytics_events')
      .select('session_id, event_type, path, created_at')
      .eq('store_id', storeId)
      .gte('created_at', thirtyDaysAgo)
      .limit(1000),
    admin.from('chat_conversations').select('id, mode').eq('store_id', storeId),
  ]);

  const byDay = new Map<string, { date: string; revenueCents: number; ordersCount: number }>();
  for (const o of orders ?? []) {
    if (o.status === 'cancelled' || o.status === 'refunded') continue;
    const day = String(o.created_at).slice(0, 10);
    const entry = byDay.get(day) ?? { date: day, revenueCents: 0, ordersCount: 0 };
    entry.revenueCents += Number(o.total_cents ?? 0);
    entry.ordersCount += 1;
    byDay.set(day, entry);
  }

  const allEvents = events ?? [];
  const pageViews = allEvents.filter((e) => e.event_type === 'page_view').length;
  const productViews = allEvents.filter((e) => e.event_type === 'product_view').length;
  const addToCarts = allEvents.filter((e) => e.event_type === 'add_to_cart').length;
  const checkoutStarts = allEvents.filter((e) => e.event_type === 'checkout_start').length;
  const completedOrders = (orders ?? []).filter((o) => o.status !== 'cancelled' && o.status !== 'refunded').length;
  const liveSessions = new Set(
    allEvents.filter((e) => e.created_at >= fifteenMinsAgo).map((e) => e.session_id)
  ).size;

  const chatRows = chats ?? [];

  return jsonOk(c, {
    revenueTimeseries: Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date)),
    topProducts: (products ?? []).map((p) => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      priceCents: p.price_cents,
      salesCount: p.sales_count,
      ratingAvg: Number(p.rating_avg ?? 0),
    })),
    funnel: {
      pageViews,
      productViews,
      addToCarts,
      checkoutStarts,
      completedOrders,
    },
    chatMetrics: {
      totalConversations: chatRows.length,
      aiHandled: chatRows.filter((ch) => ch.mode === 'ai').length,
      humanOrEscalated: chatRows.filter((ch) => ch.mode !== 'ai').length,
    },
    liveVisitors: liveSessions,
  });
});

/**
 * GET /seller/stores/:storeId/low-stock?threshold=5&limit=1..50
 *
 * Established platforms (Shopify, Etsy) surface a low-stock alert list in the
 * seller dashboard — out-of-stock listings lose sales silently. This returns
 * the store's tracked-inventory active products at or below the threshold,
 * emptiest first, so the dashboard can render an "restock these" list.
 * Lean projection: a dashboard widget needs one image and the stock number,
 * not the full product DTO.
 * meta.count is the WHOLE-STORE match count (exact PostgREST count riding the
 * same single query via content-range; rows are capped separately by `limit`)
 * — the badge must stay honest when the store has more low-stock products
 * than one page can show.
 */
sellerRoutes.get('/seller/stores/:storeId/low-stock', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);

  const rawThreshold = Number(c.req.query('threshold'));
  const threshold = Number.isFinite(rawThreshold) && rawThreshold > 0 ? Math.min(Math.trunc(rawThreshold), 50) : 5;
  const rawLimit = Number(c.req.query('limit'));
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.trunc(rawLimit), 50) : 20;

  const admin = createAdminClient(c.env);
  // One query returns BOTH the capped page and the exact whole-store match
  // count ({count: 'exact'} rides the same request via the content-range
  // header) — a second counting round-trip would be pure overhead, and a
  // products.length count would silently cap the badge at `limit`.
  const { data: rows, count, error } = await admin
    .from('products')
    .select('id, slug, title, sku, stock_qty, price_cents, images, updated_at', { count: 'exact' })
    .eq('store_id', storeId)
    .eq('status', 'active')
    .eq('track_inventory', true)
    .lte('stock_qty', threshold)
    .order('stock_qty', { ascending: true })
    .order('updated_at', { ascending: false })
    .limit(limit);

  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  const products = (rows ?? []).map((row) => {
    const images = Array.isArray(row.images) ? row.images : [];
    return {
      id: String(row.id),
      slug: String(row.slug),
      title: String(row.title),
      sku: row.sku ? String(row.sku) : null,
      stockQty: Number(row.stock_qty ?? 0),
      priceCents: Number(row.price_cents ?? 0),
      image: typeof images[0] === 'string' ? images[0] : null,
      updatedAt: String(row.updated_at ?? ''),
    };
  });

  // Fall back to the page length only when PostgREST withholds the exact
  // count (defensive: some proxies strip content-range). A real 0 stays 0.
  return jsonOk(c, {
    products,
    meta: { threshold, count: typeof count === 'number' ? count : products.length },
  });
});

// ============================================================================
// PRODUCT CSV IMPORT / EXPORT
// Round-trip: GET .../products/export.csv emits exactly the header the
// importer accepts. Commit is all-or-nothing: a single bulk insert request
// (PostgREST wraps it in one transaction), and ANY validation error first
// returns 422 with the row-level report — a half-imported catalog is never
// an acceptable end state.
// ============================================================================

sellerRoutes.post('/seller/stores/:storeId/products/import', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const body = await parseJsonBody(c, ImportProductsSchema);

  const parsed = parseProductCsv(body.csv);
  const report = parsed.errors;

  if (report.length > 0) {
    // Dry-run AND commit share the same honest failure shape: no partial
    // state, every problem is a row-numbered error the seller can fix.
    return jsonOk(c, {
      mode: body.mode,
      ok: false,
      totalRows: parsed.dataRowCount,
      validRows: parsed.inputs.length,
      invalidRows: parsed.dataRowCount - parsed.inputs.length,
      errors: report,
      note:
        'Variants are not part of CSV v1 — import products first, then add variants in the dashboard.',
    });
  }

  if (body.mode === 'dry-run') {
    return jsonOk(c, {
      mode: 'dry-run',
      ok: true,
      totalRows: parsed.inputs.length,
      validRows: parsed.inputs.length,
      invalidRows: 0,
      errors: [],
      note:
        'Dry-run passed. Switch mode to "commit" to insert all rows in one transaction.',
    });
  }

  const admin = createAdminClient(c.env);
  const inserts = parsed.inputs.map((input) => ({
    store_id: storeId,
    title: input.title,
    slug: input.slug,
    subtitle: input.subtitle,
    description: input.description,
    brand: input.brand,
    fulfillment_type: input.fulfillmentType,
    category_id: input.categoryId,
    subcategory_id: input.subcategoryId,
    price_cents: input.priceCents,
    compare_at_price_cents: input.compareAtPriceCents ?? null,
    cost_cents: input.costCents ?? null,
    sku: input.sku ?? null,
    stock_qty: input.stockQty,
    track_inventory: input.trackInventory,
    service_slots: [],
    wholesale_tiers: [],
    images: input.images,
    specs: {},
    tags: input.tags,
    status: input.status,
  }));

  const { error } = await admin.from('products').insert(inserts);
  if (error) {
    // Single bulk insert = single transaction on PostgREST: the rollback is
    // the database's, so an existing-slug conflict cannot half-commit.
    throw new ApiError(
      409,
      'IMPORT_CONFLICT',
      `Database rejected the bulk insert (rolled back, nothing imported): ${error.message}`
    );
  }

  return jsonOk(
    c,
    {
      mode: 'commit',
      ok: true,
      totalRows: inserts.length,
      validRows: inserts.length,
      invalidRows: 0,
      errors: [],
      inserted: inserts.length,
    },
    201
  );
});

sellerRoutes.get('/seller/stores/:storeId/products/export.csv', requireAuth, async (c) => {
  const storeId = c.req.param('storeId');
  await assertStoreOwner(c, storeId);
  const admin = createAdminClient(c.env);
  const { data, error } = await admin
    .from('products')
    .select('*')
    .eq('store_id', storeId)
    .order('created_at', { ascending: true });
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  const csv = productsToCsv((data ?? []).map((row) => mapProductRow(row)));
  const storeSlug = String(storeId).slice(0, 8);
  return c.body(csv, 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="products-${storeSlug}.csv"`,
  });
});
