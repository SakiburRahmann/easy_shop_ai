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
const PROD_ID = "66666666-0000-4000-8000-0000000000c1";
const STORE_ID = "55555555-0000-4000-8000-0000000000c1";
const REVIEW_ID = "77777777-0000-4000-8000-0000000000c1";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("engagement mutations reject archived/suspended products and stores cleanly with 404", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes("/auth/v1/user")) {
        return jsonResponse({ id: USER_ID, email: "buyer@example.com", user_metadata: {} });
      }
      if (url.includes("/rest/v1/profiles")) {
        return jsonResponse({ id: USER_ID, email: "buyer@example.com", role: "customer", full_name: "Ada" });
      }
      if (url.includes("/rest/v1/products")) {
        return jsonResponse({
          id: PROD_ID,
          store_id: STORE_ID,
          status: "archived",
          stores: { owner_id: "22222222-2222-4222-8222-222222222202", status: "active" },
        });
      }
      if (url.includes("/rest/v1/stores")) {
        return jsonResponse({ id: STORE_ID, status: "suspended" });
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const wishAddRes = await app.request(
    `/api/v1/me/wishlist/${PROD_ID}`,
    { method: "POST", headers: { Authorization: "Bearer test-token" } },
    TEST_ENV
  );
  assert.equal(wishAddRes.status, 404);

  const qnaRes = await app.request(
    `/api/v1/products/${PROD_ID}/qna`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-token" },
      body: JSON.stringify({ question: "Does this still ship?" }),
    },
    TEST_ENV
  );
  assert.equal(qnaRes.status, 404);

  const followRes = await app.request(
    `/api/v1/stores/${STORE_ID}/follow`,
    { method: "POST", headers: { Authorization: "Bearer test-token" } },
    TEST_ENV
  );
  assert.equal(followRes.status, 404);
});

test("GET /me/wishlist drops archived products & suspended stores and selects variants", async (t) => {
  let wishSelect = "";
  t.mock.method(
    globalThis,
    "fetch",
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const u = new URL(url);
      if (u.pathname.includes("/auth/v1/user")) {
        return jsonResponse({ id: USER_ID, email: "buyer@example.com", user_metadata: {} });
      }
      if (u.pathname.includes("/rest/v1/profiles")) {
        return jsonResponse({ id: USER_ID, email: "buyer@example.com", role: "customer", full_name: "Ada" });
      }
      if (u.pathname.includes("/rest/v1/wishlists")) {
        wishSelect = u.searchParams.get("select") ?? "";
        return jsonResponse([
          {
            product_id: PROD_ID,
            created_at: "2026-12-06T12:00:00Z",
            products: {
              id: PROD_ID,
              slug: "active-prod",
              title: "Active Prod",
              store_id: STORE_ID,
              status: "active",
              product_variants: [{ id: "var-1", title: "Default", price_cents: 1200, stock_qty: 4, options: {}, is_default: true }],
              stores: { name: "Kuro", slug: "kuro", currency: "JPY", status: "active" },
            },
          },
          {
            product_id: "66666666-0000-4000-8000-0000000000c2",
            created_at: "2026-12-06T11:00:00Z",
            products: {
              id: "66666666-0000-4000-8000-0000000000c2",
              slug: "archived-prod",
              title: "Archived Prod",
              store_id: STORE_ID,
              status: "archived",
              stores: { name: "Kuro", slug: "kuro", currency: "JPY", status: "active" },
            },
          },
          {
            product_id: "66666666-0000-4000-8000-0000000000c3",
            created_at: "2026-12-06T10:00:00Z",
            products: {
              id: "66666666-0000-4000-8000-0000000000c3",
              slug: "suspended-store-prod",
              title: "Suspended Store Prod",
              store_id: "55555555-0000-4000-8000-0000000000c9",
              status: "active",
              stores: { name: "Susp", slug: "susp", currency: "USD", status: "suspended" },
            },
          },
        ]);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request("/api/v1/me/wishlist", { headers: { Authorization: "Bearer test-token" } }, TEST_ENV);
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: { products: Array<{ slug: string; storeCurrency?: string; variants?: unknown[] }> };
  };
  assert.ok(wishSelect.includes("product_variants("));
  assert.equal(body.data.products.length, 1);
  assert.equal(body.data.products[0]!.slug, "active-prod");
  assert.equal(body.data.products[0]!.storeCurrency, "JPY");
  assert.equal(body.data.products[0]!.variants?.length, 1);
});

test("engagement DELETE endpoints surface DB errors instead of returning 200", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    (async (input: unknown, init?: { method?: string }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes("/auth/v1/user")) {
        return jsonResponse({ id: USER_ID, email: "buyer@example.com", user_metadata: {} });
      }
      if (url.includes("/rest/v1/profiles")) {
        return jsonResponse({ id: USER_ID, email: "buyer@example.com", role: "customer", full_name: "Ada" });
      }
      if ((init?.method ?? "GET") === "DELETE") {
        return jsonResponse({ message: "delete failed" }, 500);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  for (const path of [
    `/api/v1/products/${PROD_ID}/reviews/${REVIEW_ID}/votes`,
    `/api/v1/me/wishlist/${PROD_ID}`,
    `/api/v1/stores/${STORE_ID}/follow`,
  ]) {
    const res = await app.request(path, { method: "DELETE", headers: { Authorization: "Bearer test-token" } }, TEST_ENV);
    assert.equal(res.status, 500, `expected 500 DB_ERROR for DELETE ${path}`);
  }
});

test("POST /analytics/track and /discounts/validate reject whitespace-only strings", async () => {
  const trackRes = await app.request(
    "/api/v1/analytics/track",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storeId: STORE_ID, sessionId: "    ", eventType: "page_view" }),
    },
    TEST_ENV
  );
  assert.equal(trackRes.status, 400);

  const discRes = await app.request(
    "/api/v1/discounts/validate",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storeId: STORE_ID, code: "   ", subtotalCents: 2000 }),
    },
    TEST_ENV
  );
  assert.equal(discRes.status, 400);
});
