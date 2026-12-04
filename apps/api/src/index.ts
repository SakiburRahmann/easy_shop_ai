import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { registerErrorHandlers } from './lib/errors.js';
import type { AppEnv } from './lib/types.js';
import { requestContext } from './middleware/auth.js';
import { authRoutes } from './routes/auth.js';
import { healthRoutes } from './routes/health.js';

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

registerErrorHandlers(app);

export default app;
