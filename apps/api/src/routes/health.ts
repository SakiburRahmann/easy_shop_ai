import { Hono } from 'hono';
import { BUSINESS_TAXONOMY } from '@easyshop/shared';
import { jsonOk } from '../lib/errors.js';
import { createAdminClient } from '../lib/supabase.js';
import type { AppEnv } from '../lib/types.js';

export const healthRoutes = new Hono<AppEnv>();

healthRoutes.get('/health', (c) =>
  jsonOk(c, {
    status: 'ok',
    service: 'easyshop-api',
    timestamp: new Date().toISOString(),
  })
);

healthRoutes.get('/keepalive', async (c) => {
  try {
    const admin = createAdminClient(c.env);
    const { count, error } = await admin
      .from('stores')
      .select('id', { count: 'exact', head: true });
    return jsonOk(c, {
      status: error ? 'degraded' : 'ok',
      supabaseConnected: !error,
      storeCount: count ?? 0,
      timestamp: new Date().toISOString(),
    });
  } catch {
    return jsonOk(c, {
      status: 'degraded',
      supabaseConnected: false,
      timestamp: new Date().toISOString(),
    });
  }
});

healthRoutes.get('/taxonomy', (c) => jsonOk(c, BUSINESS_TAXONOMY));
