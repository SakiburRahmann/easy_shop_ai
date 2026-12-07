import test from "node:test";
import assert from "node:assert/strict";
import app from "../index.js";

const TEST_ENV = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SECRET_KEY: "service-key",
};

type FetchLike = (input: unknown, init?: unknown) => Promise<Response>;

const USER_ID = "11111111-1111-4111-8111-111111111101";
const STORE_ID = "55555555-0000-4000-8000-0000000000b1";
const PROD_ID = "66666666-0000-4000-8000-0000000000b1";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("product review upsert stamps verified_purchase from paid orders (migration 2010)", async (t) => {
  let upsertPayload: Record<string, unknown> | null = null;
  let paidOrder = true;

  t.mock.method(
    globalThis,
    "fetch",
    (async (input: unknown, init?: { method?: string; body?: unknown }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const u = new URL(url);
      const method = init?.method ?? "GET";
      if (u.pathname.includes("/auth/v1/user")) {
        return jsonResponse({ id: USER_ID, email: "buyer@example.com", user_metadata: {} });
      }
      if (u.pathname.includes("/rest/v1/profiles")) {
        return jsonResponse({ id: USER_ID, email: "buyer@example.com", role: "customer", full_name: "Ada" });
      }
      if (u.pathname.includes("/rest/v1/products")) {
        return jsonResponse({
          id: PROD_ID,
          store_id: STORE_ID,
          status: "active",
          stores: [{ status: "active" }],
        });
      }
      if (u.pathname.includes("/rest/v1/order_items")) {
        return jsonResponse(paidOrder ? [{ id: "oi-1" }] : []);
      }
      if (u.pathname.includes("/rest/v1/product_reviews") && method === "POST") {
        upsertPayload = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
        return jsonResponse({ id: PROD_ID, ...upsertPayload });
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    `/api/v1/products/${PROD_ID}/reviews`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-token" },
      body: JSON.stringify({ rating: 5, title: "Great", body: "Loved it." }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 201);
  assert.ok(upsertPayload, "review upsert must have been sent");
  assert.equal(upsertPayload!["verified_purchase"], true, "buyer with a paid order must be flagged verified");

  // Same reviewer, no paid order anywhere -> badge must NOT be granted.
  paidOrder = false;
  upsertPayload = null;
  const res2 = await app.request(
    `/api/v1/products/${PROD_ID}/reviews`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-token" },
      body: JSON.stringify({ rating: 2, title: "Meh", body: "Could not find the paid order." }),
    },
    TEST_ENV
  );
  assert.equal(res2.status, 201);
  assert.ok(upsertPayload, "second review upsert must have been sent");
  assert.equal(upsertPayload!["verified_purchase"], false, "no paid order -> not a verified purchase");
});
