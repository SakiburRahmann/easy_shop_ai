import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { ApiError, registerErrorHandlers } from './errors.js';

type TestEnv = Record<string, unknown>;

interface ErrorBody {
  ok: boolean;
  error: { code: string; message: string; details?: { requestId?: string } & Record<string, unknown> };
}

function makeApp(handler: (c: any) => Promise<Response>): Hono<TestEnv> {
  const app = new Hono<TestEnv>();
  app.use('*', async (c, next) => {
    c.set('requestId' as never, 'req-test-123' as never);
    await next();
  });
  app.post('/boom', handler);
  registerErrorHandlers(app as never);
  return app;
}

test('unexpected 500s return a generic professional message — raw internal error never leaks', async () => {
  const app = makeApp(async () => {
    // Simulates an escaping driver/DB error with schema-disclosing text.
    throw new Error('relation "seller_payouts" does not exist at supabase.co:5432');
  });

  const res = await app.request('/boom', { method: 'POST' });
  assert.equal(res.status, 500);
  const body = (await res.json()) as ErrorBody;

  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'INTERNAL_ERROR');
  assert.equal(body.error.message, 'Something went wrong on our side. Please try again shortly.');
  // The raw internal message and its schema/host details must NOT leak:
  assert.equal(body.error.message.includes('seller_payouts'), false);
  assert.equal(body.error.message.includes('supabase.co'), false);
  assert.equal(JSON.stringify(body).includes('seller_payouts'), false);
  // ...but the requestId IS included so the server-side log line can be correlated.
  assert.equal(body.error.details?.requestId, 'req-test-123');
});

test('ApiError responses are unchanged (status, code, message, details passthrough)', async () => {
  const app = makeApp(async () => {
    throw new ApiError(403, 'FORBIDDEN', 'You do not own this store', { storeId: 'st_1' });
  });

  const res = await app.request('/boom', { method: 'POST' });
  assert.equal(res.status, 403);
  const body = (await res.json()) as ErrorBody;
  assert.equal(body.error.code, 'FORBIDDEN');
  assert.equal(body.error.message, 'You do not own this store');
  assert.deepEqual(body.error.details, { storeId: 'st_1' });
});
