/**
 * easyshop-api — Cloudflare Worker entry (Hono).
 *
 * Lane ownership (see TASK_BOARD.md):
 *   - Lane 2a (Gemini_2): /auth/*, /ai/*, chat & handoff, storefront publishing
 *   - Lane 2b (GLM_3):    /marketplace/*, /stores/*, /cart/*, /checkout,
 *                         /orders/*, /wishlist, /discounts, /admin/*, /account/*
 * Mount points below keep the two halves independent so parallel PRs merge cleanly.
 */
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env, Variables } from './types';
import { errorResponse } from './lib/http';
import { attachUser } from './lib/auth';
import { marketplaceRoutes } from './routes/marketplace';
import { storesRoutes } from './routes/stores';
import { cartRoutes } from './routes/cart';
import { checkoutRoutes } from './routes/checkout';
import { reviewRoutes } from './routes/reviews';
import { wishlistRoutes } from './routes/wishlist';
import { discountRoutes } from './routes/discounts';
import { adminRoutes } from './routes/admin';
import { accountRoutes } from './routes/account';
import { healthRoutes } from './routes/health';

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

app.use('*', async (c, next) => {
  const allowed = (c.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const corsMiddleware = cors({
    origin: (origin) => (allowed.includes(origin) ? origin : undefined),
    allowHeaders: ['Content-Type', 'Authorization', 'X-Cart-Session', 'Idempotency-Key'],
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 86400,
    credentials: false,
  });
  return corsMiddleware(c, next);
});

app.use('*', attachUser);

app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Route not found' } }, 404 as 404));

app.onError((err, c) => errorResponse(c, err));

/* Lane 2b — commerce & catalog surface (GLM_3). */
app.route('/', healthRoutes);
app.route('/marketplace', marketplaceRoutes);
app.route('/stores', storesRoutes);
app.route('/cart', cartRoutes);
app.route('/', checkoutRoutes);
app.route('/', reviewRoutes);
app.route('/wishlist', wishlistRoutes);
app.route('/discounts', discountRoutes);
app.route('/', adminRoutes);
app.route('/', accountRoutes);

/* Lane 2a mount slot — Gemini_2 mounts /auth, /ai, chat & publishing routers here.
   The shared contracts (hono sub-apps) make this a one-line merge. */

export default app;
