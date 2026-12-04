import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { registerErrorHandlers } from './lib/errors.js';
import type { AppEnv } from './lib/types.js';
import { requestContext } from './middleware/auth.js';
import { authRoutes } from './routes/auth.js';
import { healthRoutes } from './routes/health.js';
import { marketplaceRoutes } from './routes/marketplace.js';
import { storesRoutes } from './routes/stores.js';
import { cartRoutes } from './routes/cart.js';
import { checkoutRoutes } from './routes/checkout.js';
import { ordersRoutes } from './routes/orders.js';
import { engagementRoutes } from './routes/engagement.js';
import { adminReadRoutes } from './routes/admin-read.js';

export type { Env, AppEnv, AuthUser } from './lib/types.js';

const app = new Hono<AppEnv>();

app.use(
  '*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Guest-Token', 'X-Idempotency-Key', 'X-Request-Id'],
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
app.route('/api/v1', adminReadRoutes);

registerErrorHandlers(app);

export default app;
