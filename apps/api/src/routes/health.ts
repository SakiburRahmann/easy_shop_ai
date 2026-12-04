/**
 * Health + meta endpoints (used by the Supabase keep-alive CI workflow).
 *   GET /health — liveness + build info (cheap, no DB calls)
 */
import { Hono } from 'hono';
import type { Env, Variables } from '../types';
import { ok } from '../lib/http';

export const healthRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

healthRoutes.get('/health', (c) => {
  return ok(c, {
    status: 'healthy',
    service: 'easyshop-api',
    environment: c.env.ENVIRONMENT,
    timestamp: new Date().toISOString(),
  });
});
