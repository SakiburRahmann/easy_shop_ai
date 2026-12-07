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
const CONV_ID = "77777777-0000-4000-8000-0000000000b1";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("PATCH /api/v1/me rejects empty update with 400 EMPTY_UPDATE and whitespace fullName with 400 VALIDATION_ERROR", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes("/auth/v1/user")) {
        return jsonResponse({ id: USER_ID, email: "buyer@example.com", user_metadata: {} });
      }
      if (url.includes("/rest/v1/profiles")) {
        return jsonResponse({
          id: USER_ID,
          email: "buyer@example.com",
          role: "customer",
          full_name: "Ada Lovelace",
          avatar_url: null,
        });
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const emptyRes = await app.request(
    "/api/v1/me",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-token" },
      body: JSON.stringify({}),
    },
    TEST_ENV
  );
  assert.equal(emptyRes.status, 400);
  const emptyBody = (await emptyRes.json()) as { error: { code: string } };
  assert.equal(emptyBody.error.code, "EMPTY_UPDATE");

  const blankNameRes = await app.request(
    "/api/v1/me",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-token" },
      body: JSON.stringify({ fullName: "   " }),
    },
    TEST_ENV
  );
  assert.equal(blankNameRes.status, 400);
  const blankBody = (await blankNameRes.json()) as { error: { code: string } };
  assert.equal(blankBody.error.code, "VALIDATION_ERROR");
});

test("POST /api/v1/me/device-token trims token and rejects whitespace-only tokens", async (t) => {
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
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    "/api/v1/me/device-token",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-token" },
      body: JSON.stringify({ expoPushToken: "     ", platform: "android" }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 400);
});

test("POST /api/v1/stores/:storeId/chat/messages selects brand + service_slots and preserves escalated mode/reason", async (t) => {
  let prodSelect = "";
  let convPatchPayload: Record<string, unknown> | null = null;
  let geminiSystemPrompt = "";

  t.mock.method(
    globalThis,
    "fetch",
    (async (input: unknown, init?: { method?: string; body?: unknown }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const u = new URL(url);
      if (u.hostname === "generativelanguage.googleapis.com") {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as {
          systemInstruction?: { parts?: Array<{ text?: string }> };
        };
        geminiSystemPrompt = parsed.systemInstruction?.parts?.[0]?.text ?? "";
        return jsonResponse({
          candidates: [
            {
              content: {
                role: "model",
                parts: [{ text: JSON.stringify({ reply: "SonicLabs slot 10:00 is open.", escalated: false }) }],
              },
            },
          ],
        });
      }
      if (u.pathname.includes("/auth/v1/user")) {
        return jsonResponse({ id: USER_ID, email: "buyer@example.com", user_metadata: {} });
      }
      if (u.pathname.includes("/rest/v1/profiles")) {
        return jsonResponse({ id: USER_ID, email: "buyer@example.com", role: "customer", full_name: "Ada" });
      }
      if (u.pathname.includes("/rest/v1/stores")) {
        return jsonResponse({
          id: STORE_ID,
          owner_id: "22222222-2222-4222-8222-222222222202",
          name: "Nordic Audio",
          slug: "nordic-audio",
          description: "Hi-fi shop",
          currency: "EUR",
          status: "active",
        });
      }
      if (u.pathname.includes("/rest/v1/chat_conversations")) {
        if ((init?.method ?? "GET") === "PATCH") {
          convPatchPayload = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
          return jsonResponse({
            id: CONV_ID,
            store_id: STORE_ID,
            customer_id: USER_ID,
            guest_token: null,
            mode: convPatchPayload.mode,
            escalated_reason: convPatchPayload.escalated_reason,
            unread_by_seller: convPatchPayload.unread_by_seller,
            unread_by_customer: 0,
            last_message_at: "2026-12-06T12:00:00Z",
            created_at: "2026-12-06T11:00:00Z",
            updated_at: "2026-12-06T12:00:00Z",
            stores: { id: STORE_ID, name: "Nordic Audio", slug: "nordic-audio" },
          });
        }
        return jsonResponse({
          id: CONV_ID,
          store_id: STORE_ID,
          customer_id: USER_ID,
          guest_token: null,
          mode: "escalated",
          escalated_reason: "Prior refund escalation",
          unread_by_seller: 1,
          unread_by_customer: 0,
          last_message_at: "2026-12-06T11:30:00Z",
          created_at: "2026-12-06T11:00:00Z",
          updated_at: "2026-12-06T11:30:00Z",
          stores: { id: STORE_ID, name: "Nordic Audio", slug: "nordic-audio" },
        });
      }
      if (u.pathname.includes("/rest/v1/products")) {
        prodSelect = u.searchParams.get("select") ?? "";
        return jsonResponse([
          {
            id: PROD_ID,
            slug: "studio-tuning",
            title: "Studio Tuning",
            brand: "SonicLabs",
            price_cents: 9500,
            stock_qty: 0,
            track_inventory: false,
            fulfillment_type: "service",
            service_slots: [{ date: "2026-12-10", startTime: "10:00", endTime: "11:00", available: true }],
            wholesale_tiers: [],
            description: "Acoustic calibration",
            product_variants: [],
          },
        ]);
      }
      if (u.pathname.includes("/rest/v1/chat_messages")) {
        if ((init?.method ?? "GET") === "POST") {
          const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
          return jsonResponse({
            id: "88888888-0000-4000-8000-0000000000b1",
            conversation_id: CONV_ID,
            sender_id: body.sender_id ?? null,
            sender_role: body.sender_role,
            content: body.content,
            metadata: body.metadata ?? {},
            created_at: "2026-12-06T12:00:00Z",
          });
        }
        return jsonResponse([]);
      }
      if (
        u.pathname.includes("/rest/v1/store_ai_configs") ||
        u.pathname.includes("/rest/v1/discounts") ||
        u.pathname.includes("/rest/v1/orders") ||
        u.pathname.includes("/rest/v1/notifications")
      ) {
        return jsonResponse([]);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    `/api/v1/stores/${STORE_ID}/chat/messages`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-token" },
      body: JSON.stringify({ content: "Do you carry SonicLabs and open slots?" }),
    },
    { ...TEST_ENV, GEMINI_API_KEY: "fake-gemini-key" }
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: { conversation: { mode: string; escalatedReason: string | null; unreadBySeller: number } };
  };
  assert.equal(body.ok, true);
  assert.ok(prodSelect.includes("brand"), "products select must include brand");
  assert.ok(prodSelect.includes("service_slots"), "products select must include service_slots");
  assert.ok(geminiSystemPrompt.includes("STORE CURRENCY: EUR"), "AI context must include store currency");
  assert.ok(geminiSystemPrompt.includes("SonicLabs"), "AI context must include product brand");
  assert.equal(convPatchPayload?.["mode"], "escalated", "must not downgrade escalated mode back to ai");
  assert.equal(convPatchPayload?.["escalated_reason"], "Prior refund escalation");
  assert.equal(body.data.conversation.mode, "escalated");
  assert.equal(body.data.conversation.escalatedReason, "Prior refund escalation");
  assert.equal(body.data.conversation.unreadBySeller, 2);
});

test("GET /api/v1/stores escapes ILIKE wildcards and ignores delimiter-only q", async (t) => {
  const seenStoreUrls: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    (async (input: unknown): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes("/rest/v1/stores")) seenStoreUrls.push(url);
      return jsonResponse([], 200);
    }) as FetchLike
  );

  const wildcardRes = await app.request("/api/v1/stores?q=100%25_kuro", {}, TEST_ENV);
  assert.equal(wildcardRes.status, 200);
  const escapedOr = new URL(seenStoreUrls[0]!).searchParams.get("or") ?? "";
  assert.ok(escapedOr.includes("100\\%\\_kuro"), `expected escaped wildcards in ${escapedOr}`);

  const delimRes = await app.request("/api/v1/stores?q=,,,()", {}, TEST_ENV);
  assert.equal(delimRes.status, 200);
  const delimOr = new URL(seenStoreUrls[1]!).searchParams.get("or");
  assert.equal(delimOr, null, "delimiter-only q should not inject .or() filter");
});

test("POST /api/v1/analytics/events validates active store, matching product, and DB insert errors", async (t) => {
  let mode: "no_store" | "no_prod" | "db_fail" | "ok" = "no_store";

  t.mock.method(
    globalThis,
    "fetch",
    (async (input: unknown, init?: { method?: string }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      if (url.includes("/rest/v1/stores")) {
        return jsonResponse(mode === "no_store" ? null : { id: STORE_ID });
      }
      if (url.includes("/rest/v1/products")) {
        return jsonResponse(mode === "no_prod" ? null : { id: PROD_ID });
      }
      if (url.includes("/rest/v1/store_analytics_events") && (init?.method ?? "GET") === "POST") {
        if (mode === "db_fail") {
          return jsonResponse({ message: "insert failed" }, 500);
        }
        return jsonResponse({ recorded: true }, 201);
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const missingStoreRes = await app.request(
    "/api/v1/analytics/events",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storeId: STORE_ID, eventType: "page_view" }),
    },
    TEST_ENV
  );
  assert.equal(missingStoreRes.status, 404);

  mode = "no_prod";
  const missingProdRes = await app.request(
    "/api/v1/analytics/events",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storeId: STORE_ID, productId: PROD_ID, eventType: "product_view" }),
    },
    TEST_ENV
  );
  assert.equal(missingProdRes.status, 404);

  mode = "db_fail";
  const dbFailRes = await app.request(
    "/api/v1/analytics/events",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storeId: STORE_ID, productId: PROD_ID, eventType: "product_view" }),
    },
    TEST_ENV
  );
  assert.equal(dbFailRes.status, 500);

  mode = "ok";
  const okRes = await app.request(
    "/api/v1/analytics/events",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storeId: STORE_ID, productId: PROD_ID, eventType: "product_view" }),
    },
    TEST_ENV
  );
  assert.equal(okRes.status, 201);
});

test("POST chat/messages with requestHuman notifies the owner WITHOUT stopping the AI (owner directive 2026-12-07)", async (t) => {
  let convPatchPayload: Record<string, unknown> | null = null;
  const insertedMessages: Array<Record<string, unknown>> = [];
  const insertedNotifications: Array<Record<string, unknown>> = [];

  t.mock.method(
    globalThis,
    "fetch",
    (async (input: unknown, init?: { method?: string; body?: unknown }): Promise<Response> => {
      const url = String((input as { url?: string })?.url ?? input);
      const u = new URL(url);
      const method = init?.method ?? "GET";
      const bodyObj = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
      if (u.pathname.includes("/auth/v1/user")) {
        return jsonResponse({ id: USER_ID, email: "buyer@example.com", user_metadata: {} });
      }
      if (u.pathname.includes("/rest/v1/profiles")) {
        return jsonResponse({ id: USER_ID, email: "buyer@example.com", role: "customer", full_name: "Ada" });
      }
      if (u.pathname.includes("/rest/v1/stores")) {
        return jsonResponse({
          id: STORE_ID,
          owner_id: "22222222-2222-4222-8222-222222222202",
          name: "Nordic Audio",
          slug: "nordic-audio",
          description: "Hi-fi shop",
          currency: "EUR",
          status: "active",
        });
      }
      if (u.pathname.includes("/rest/v1/chat_conversations")) {
        if (method === "PATCH") {
          convPatchPayload = bodyObj;
          return jsonResponse({
            id: CONV_ID,
            store_id: STORE_ID,
            customer_id: USER_ID,
            guest_token: null,
            mode: "ai",
            escalated_reason: null,
            unread_by_seller: bodyObj.unread_by_seller ?? 0,
            unread_by_customer: 0,
            last_message_at: "2026-12-07T12:00:00Z",
            created_at: "2026-12-07T11:00:00Z",
            updated_at: "2026-12-07T12:00:00Z",
            stores: { id: STORE_ID, name: "Nordic Audio", slug: "nordic-audio" },
          });
        }
        return jsonResponse({
          id: CONV_ID,
          store_id: STORE_ID,
          customer_id: USER_ID,
          guest_token: null,
          mode: "ai",
          escalated_reason: null,
          unread_by_seller: 0,
          unread_by_customer: 0,
          last_message_at: "2026-12-07T11:00:00Z",
          created_at: "2026-12-07T11:00:00Z",
          updated_at: "2026-12-07T11:00:00Z",
          stores: { id: STORE_ID, name: "Nordic Audio", slug: "nordic-audio" },
        });
      }
      if (u.pathname.includes("/rest/v1/chat_messages") && method === "POST") {
        insertedMessages.push(bodyObj);
        return jsonResponse({
          id: PROD_ID,
          conversation_id: CONV_ID,
          sender_id: bodyObj.sender_role === "customer" ? USER_ID : null,
          sender_role: bodyObj.sender_role,
          content: bodyObj.content,
          metadata: {},
          created_at: "2026-12-07T12:00:01Z",
        });
      }
      if (u.pathname.includes("/rest/v1/notifications") && method === "POST") {
        insertedNotifications.push(bodyObj);
        return jsonResponse({ id: PROD_ID });
      }
      return jsonResponse([], 404);
    }) as FetchLike
  );

  const res = await app.request(
    `/api/v1/stores/${STORE_ID}/chat/messages`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-token" },
      body: JSON.stringify({ content: "I want to talk to a person about my refund.", requestHuman: true }),
    },
    TEST_ENV
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    data: { escalated: boolean; assistantMessage: { senderRole: string } | null };
  };
  assert.equal(body.data.escalated, false, "customer human request must NOT escalate/stop the AI");
  assert.equal(body.data.assistantMessage?.senderRole, "system");
  assert.ok(convPatchPayload, "conversation PATCH must have been sent");
  assert.equal(convPatchPayload["mode"], undefined, "conversation mode must not be flipped by a customer request — only seller takeover does");
  assert.equal(Number(convPatchPayload["unread_by_seller"]), 1, "seller must be marked unread");
  assert.equal(insertedNotifications.length, 1, "owner must receive a human_chat_requested notification");
  assert.equal(insertedMessages.length, 2, "customer message + notify-only system message");
});
