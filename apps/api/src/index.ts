import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { BUSINESS_TAXONOMY } from '@easyshop/shared';

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SECRET_KEY?: string;
  GEMINI_API_KEY?: string;
  CORS_ORIGIN?: string;
}

const app = new Hono<{ Bindings: Env }>();

app.use(
  '*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Guest-Token'],
  })
);

app.get('/api/v1/health', (c) =>
  c.json({ ok: true, data: { status: 'ok', service: 'easyshop-api', timestamp: new Date().toISOString() } })
);

app.get('/api/v1/taxonomy', (c) => c.json({ ok: true, data: BUSINESS_TAXONOMY }));

export default app;
