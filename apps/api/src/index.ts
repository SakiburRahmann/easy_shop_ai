import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { registerErrorHandlers } from './lib/errors.js';
import { isAllowedCorsOrigin } from './lib/security.js';
import type { AppEnv, Env } from './lib/types.js';
import { requestContext } from './middleware/auth.js';
import { securityHeaders } from './middleware/security-headers.js';
import { adminReadRoutes } from './routes/admin-read.js';
import { adminRoutes } from './routes/admin.js';
import { aiRoutes } from './routes/ai.js';
import { authRoutes } from './routes/auth.js';
import { cartRoutes } from './routes/cart.js';
import { chatRoutes } from './routes/chat.js';
import { checkoutRoutes } from './routes/checkout.js';
import { engagementRoutes } from './routes/engagement.js';
import { healthRoutes } from './routes/health.js';
import { leadsRoutes } from './routes/leads.js';
import { marketplaceRoutes } from './routes/marketplace.js';
import { ordersRoutes } from './routes/orders.js';
import { sellerAiRoutes } from './routes/seller-ai.js';
import { sellerRoutes } from './routes/seller.js';
import { storesRoutes } from './routes/stores.js';

export type { Env, AppEnv, AuthUser } from './lib/types.js';
// Durable Object classes MUST be exported from the entry point so wrangler
// registers them for the new_sqlite_classes migration (see wrangler.toml).
export { RateLimiterDO } from './lib/rate-limit-do.js';

const app = new Hono<AppEnv>();

app.use('*', securityHeaders);

app.use(
  '*',
  cors({
    origin: (origin, c) => {
      if (!origin) return '*';
      // Deploy-time allowlist: CORS_ORIGIN (wrangler.toml) / CORS_ALLOWED_ORIGINS
      // (comma-separated extra origins, e.g. a custom domain). Defaults still
      // cover the pages.dev web app + preview subdomains + local dev.
      // In Hono, c.env is the Worker Bindings object directly (not c.env.Bindings).
      const env = (c as { env?: Env } | undefined)?.env;
      const extraOrigins = env?.CORS_ORIGIN ?? env?.CORS_ALLOWED_ORIGINS;
      return isAllowedCorsOrigin(origin, extraOrigins) ? origin : null;
    },
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Guest-Token', 'X-Idempotency-Key', 'X-Request-Id'],
    maxAge: 86400,
  })
);

app.use('/api/v1/*', requestContext);

app.route('/api/v1', healthRoutes);
app.route('/api/v1', authRoutes);
app.route('/api/v1', marketplaceRoutes);
app.route('/api/v1', storesRoutes);
app.route('/api/v1', cartRoutes);
app.route('/api/v1', checkoutRoutes);
app.route('/api/v1', ordersRoutes);
app.route('/api/v1', engagementRoutes);
app.route('/api/v1', aiRoutes);
app.route('/api/v1', chatRoutes);
app.route('/api/v1', leadsRoutes);
app.route('/api/v1', sellerRoutes);
app.route('/api/v1', sellerAiRoutes);
app.route('/api/v1', adminReadRoutes);
app.route('/api/v1', adminRoutes);

registerErrorHandlers(app);

export default app;
