import { Hono } from 'hono';
import { z } from 'zod';
import { SubmitLeadFormSchema } from '@easyshop/shared';
import { ApiError, jsonOk, parseJsonBody } from '../lib/errors.js';
import { capMetadata } from '../lib/security.js';
import { createNotificationWithPush } from '../lib/push-notifications.js';
import { createAdminClient } from '../lib/supabase.js';
import type { AppEnv } from '../lib/types.js';
import { analyticsTrackLimiter, leadsLimiter } from '../middleware/limiters.js';

export const leadsRoutes = new Hono<AppEnv>();

leadsRoutes.post('/stores/:slug/leads', leadsLimiter.middleware, async (c) => {
  const slug = c.req.param('slug');
  const body = await parseJsonBody(c, SubmitLeadFormSchema);
  const admin = createAdminClient(c.env);

  const { data: store, error: storeErr } = await admin
    .from('stores')
    .select('id, owner_id, name')
    .eq('slug', slug)
    .eq('status', 'active')
    .maybeSingle();
  if (storeErr) throw new ApiError(500, 'DB_ERROR', storeErr.message);
  if (!store) throw new ApiError(404, 'STORE_NOT_FOUND', 'Store not found');

  const { data: lead, error: insertErr } = await admin
    .from('lead_submissions')
    .insert({
      store_id: store.id,
      user_id: c.get('userId'),
      name: body.name,
      email: body.email,
      phone: body.phone ?? null,
      subject: body.subject ?? '',
      message: body.message,
      source_page: body.sourcePage ?? 'contact',
    })
    .select('*')
    .single();
  if (insertErr) throw new ApiError(500, 'DB_ERROR', insertErr.message);

  await createNotificationWithPush(admin, {
    userId: String(store.owner_id),
    storeId: String(store.id),
    type: 'lead_submission',
    title: `New inquiry from ${body.name}`,
    body: body.subject || body.message.slice(0, 120),
    link: `/seller?storeId=${store.id}&tab=customers`,
  });

  return jsonOk(c, { lead }, 201);
});

const TrackEventSchema = z.object({
  storeId: z.string().uuid(),
  sessionId: z.string().trim().min(4).max(120),
  // contact_click (2025): mobile storefront contact taps carry their channel
  // in metadata JSONB ({channel}) — the same enum the web storefront sink
  // POST /analytics/events (stores.ts) already admits, so a native tap is
  // never 400-dropped at the sink while the identical web tap is accepted.
  // The 2025 DB CHECK admits contact_click for both endpoints.
  eventType: z.enum(['page_view', 'product_view', 'add_to_cart', 'checkout_start', 'purchase', 'chat_start', 'contact_click']).default('page_view'),
  path: z.string().max(240).default('/'),
  productId: z.string().uuid().optional(),
  metadata: z.record(z.string(), z.unknown()).default({}),
});

leadsRoutes.post('/analytics/track', analyticsTrackLimiter.middleware, async (c) => {
  const body = await parseJsonBody(c, TrackEventSchema);
  const admin = createAdminClient(c.env);

  const { data: store } = await admin
    .from('stores')
    .select('id')
    .eq('id', body.storeId)
    .eq('status', 'active')
    .maybeSingle();
  if (!store) throw new ApiError(404, 'STORE_NOT_FOUND', 'Store not found');

  if (body.productId) {
    const { data: prod } = await admin
      .from('products')
      .select('id')
      .eq('id', body.productId)
      .eq('store_id', body.storeId)
      .maybeSingle();
    if (!prod) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Product not found in this store');
  }

  const { error } = await admin.from('store_analytics_events').insert({
    store_id: body.storeId,
    session_id: body.sessionId,
    user_id: c.get('userId'),
    event_type: body.eventType,
    path: body.path,
    product_id: body.productId ?? null,
    metadata: capMetadata(body.metadata),
  });
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return jsonOk(c, { tracked: true }, 201);
});
