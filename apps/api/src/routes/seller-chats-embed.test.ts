import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../index.js';

// ---------------------------------------------------------------------------
// GET /seller/stores/:storeId/chats + /:conversationId
//
// chat_conversations carries TWO foreign keys to profiles (customer_id and
// assigned_seller_id). The routes used to embed with a bare
// `profiles(full_name, email)` hint, which PostgREST cannot resolve:
//   "Could not embed because more than one relationship was found for
//    'chat_conversations' and 'profiles'"  -> HTTP 500 on EVERY request.
// The seller dashboard Messages panel was therefore dead on production
// (found 2026-12-06 via a 16-endpoint dashboard probe).
// The fix disambiguates with `profiles!chat_conversations_customer_id_fkey`.
// These tests pin that the emitted PostgREST URL is disambiguated and that
// both customer and guest conversations map correctly.
// ---------------------------------------------------------------------------

const TEST_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SECRET_KEY: 'service-key',
};

type FetchLike = (input: unknown, init?: unknown) => Promise<Response>;

const SELLER_ID = '22222222-3333-4111-8111-111111111121';
const AUTH_TOKEN = 'qa-bearer-seller-chats-1';
const AUTH_USER = { id: SELLER_ID, email: 'qa-seller-chats@example.com', user_metadata: {} };
const PROFILE_ROW = {
  id: SELLER_ID,
  email: 'qa-seller-chats@example.com',
  role: 'seller',
  full_name: 'QA Chats Seller',
  avatar_url: null,
};
const STORE_ID = '55555555-0000-4000-8000-0000000000c1';
const STORE_ROW = { id: STORE_ID, owner_id: SELLER_ID, slug: 'qa-chats-store', name: 'QA Chats Store' };

const CONV_ID = '77777777-0000-4000-8000-0000000000c1';
const CONV_CUSTOMER = {
  id: CONV_ID,
  store_id: STORE_ID,
  customer_id: '33333333-1111-4111-8111-111111111131',
  guest_token: null,
  mode: 'ai',
  unread_by_seller: 2,
  unread_by_customer: 0,
  last_message_at: '2026-12-06T12:00:00Z',
  created_at: '2026-12-06T11:00:00Z',
  updated_at: '2026-12-06T12:00:00Z',
  profiles: { full_name: 'Mia Customer', email: 'mia@example.com' },
  stores: { name: 'QA Chats Store', slug: 'qa-chats-store' },
};
const CONV_GUEST = {
  ...CONV_CUSTOMER,
  id: '77777777-0000-4000-8000-0000000000c2',
  customer_id: null,
  guest_token: 'guest_aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
  profiles: null,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function installMocks(t: { mock: { method: (o: unknown, k: string, f: unknown) => unknown } }, opts?: { conv?: unknown }) {
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const u = new URL(url);
      const p = u.pathname;
      if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (p.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
      if (p.includes('/rest/v1/stores')) return jsonResponse(STORE_ROW); // assertStoreOwner maybeSingle
      if (p.includes('/rest/v1/chat_conversations')) {
        if (opts?.conv !== undefined && u.searchParams.get('id')) return jsonResponse(opts.conv); // maybeSingle detail
        return jsonResponse([CONV_CUSTOMER, CONV_GUEST]);
      }
      if (p.includes('/rest/v1/chat_messages')) return jsonResponse([]);
      return jsonResponse([], 404);
    }) as FetchLike
  );
}

test('seller chats list embeds profiles via the disambiguated FK hint (not bare profiles)', async (t) => {
  const seen: string[] = [];
  t.mock.method(
    globalThis,
    'fetch',
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      seen.push(url);
      const u = new URL(url);
      const p = u.pathname;
      if (p.includes('/auth/v1/user')) return jsonResponse(AUTH_USER);
      if (p.includes('/rest/v1/profiles')) return jsonResponse(PROFILE_ROW);
      if (p.includes('/rest/v1/stores')) return jsonResponse(STORE_ROW);
      if (p.includes('/rest/v1/chat_conversations')) return jsonResponse([CONV_CUSTOMER, CONV_GUEST]);
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/chats`,
    { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 200, 'the endpoint must not 500 anymore');
  const json = (await res.json()) as {
    ok: boolean;
    data: { customerId: string; customerName?: string; mode: string; unreadBySeller: number }[];
  };
  assert.equal(json.ok, true);
  assert.equal(json.data.length, 2);
  assert.equal(json.data[0]!.customerName, 'Mia Customer');
  assert.equal(json.data[1]!.customerName, 'Guest visitor');

  // Pin the PostgREST contract: the embed hint must name the FK constraint.
  const chatUrl = seen.find((u) => u.includes('/rest/v1/chat_conversations'))!;
  assert.ok(chatUrl, 'chat_conversations query issued');
  const select = new URL(chatUrl).searchParams.get('select') ?? '';
  assert.ok(
    select.includes('profiles!chat_conversations_customer_id_fkey'),
    `select must disambiguate the FK, got: ${select}`
  );
  // and must NOT contain a bare, ambiguous profiles embed
  assert.ok(!/profiles\(/.test(select), 'bare profiles embed would 500 again');
});

test('seller chat detail returns conversation + messages with disambiguated embed', async (t) => {
  installMocks(t, { conv: CONV_CUSTOMER });

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/chats/${CONV_ID}`,
    { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    ok: boolean;
    data: { conversation: { id: string; unreadBySeller: number }; messages: unknown[] };
  };
  assert.equal(json.ok, true);
  assert.equal(json.data.conversation.id, CONV_ID);
  assert.equal(json.data.conversation.unreadBySeller, 2);
  assert.deepEqual(json.data.messages, []);
});

test('seller chat detail rejects malformed conversation ids with 400', async (t) => {
  installMocks(t);

  const res = await app.request(
    `/api/v1/seller/stores/${STORE_ID}/chats/not-a-uuid`,
    { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } },
    TEST_ENV
  );
  assert.equal(res.status, 400);
  const json = (await res.json()) as { ok: boolean; error: { code: string } };
  assert.equal(json.error.code, 'INVALID_ID');
});
