import test from "node:test";
import assert from "node:assert/strict";
import {
  PlatformAINavigationActionSchema,
  PlatformAIResponseSchema,
  StoreAIResponseSchema,
  buildStoreAiFallbackTurn,
} from "./ai.js";
import type { PlatformAINavigationAction, PlatformAIResponse } from "./ai.js";
import type { ChatMessageDTO } from "./types.js";

/**
 * Platform AI wire-contract tests (G1-SHARED ARCH-03, maintainer — 2026-12-19).
 *
 * ARCH-03 deleted the web's hand-maintained mirror
 * (apps/web/src/types/ai-actions.ts) and pointed platform-ai-widget.tsx /
 * platform-ai-storage.ts at the canonical z.infer types from @easyshop/shared.
 * These tests pin the wire payload the widget consumes so the consolidation
 * can never silently drift:
 *
 * - `add_to_cart` actions arrive from the model WITHOUT quantity /
 *   requiresConfirmation; the schema defaults them (quantity 1,
 *   requiresConfirmation true). The widget's defensive `?? 1` fallback and the
 *   seller-AI confirm-sheet both depend on this defaulting behavior.
 * - `actions` / `matchedProductIds` / `matchedStoreIds` default to [] so a
 *   bare reply-only payload still renders.
 * - Unknown action types are rejected (discriminated-union strictness —
 *   a spoofed `type` must never reach the widget's switch).
 * - `open_compare` is bounded to 2..4 product ids (compare-tray capacity).
 * - Compile-time pin: the response action element type IS the navigation
 *   action union (they were two separately-maintained types before ARCH-03).
 */

// Compile-time + runtime pin: PlatformAIResponse["actions"][number] must be
// assignable to PlatformAINavigationAction (and vice versa via the schema).
const actionsElemTypePin: PlatformAINavigationAction =
  {} as PlatformAIResponse["actions"][number];
assert.ok(actionsElemTypePin !== undefined);

test("add_to_cart defaults: model may omit quantity/requiresConfirmation", () => {
  const parsed = PlatformAINavigationActionSchema.parse({
    type: "add_to_cart",
    productId: "p-1",
  });
  assert.deepEqual(parsed, {
    type: "add_to_cart",
    productId: "p-1",
    quantity: 1,
    requiresConfirmation: true,
  });
});

test("bare reply-only payload parses with defaulted empty collections", () => {
  const parsed = PlatformAIResponseSchema.parse({ reply: "Hello!" });
  assert.equal(parsed.reply, "Hello!");
  assert.deepEqual(parsed.actions, []);
  assert.deepEqual(parsed.matchedProductIds, []);
  assert.deepEqual(parsed.matchedStoreIds, []);
});

test("full widget-shaped payload round-trips through the response schema", () => {
  const payload = {
    reply: "Found 2 matches — want me to open the compare tray?",
    actions: [
      {
        type: "navigate_to_search",
        query: "wireless headphones",
        minPriceCents: 0,
        maxPriceCents: 10000,
        sort: "top_rated",
      },
      { type: "open_compare", productIds: ["p-1", "p-2"] },
      { type: "add_to_cart", productId: "p-1", quantity: 2 },
    ],
    matchedProductIds: ["p-1", "p-2"],
    matchedStoreIds: ["s-1"],
  };
  const parsed = PlatformAIResponseSchema.parse(payload);
  assert.equal(parsed.actions.length, 3);
  assert.equal(parsed.actions[0].type, "navigate_to_search");
  assert.deepEqual(parsed.actions[1], {
    type: "open_compare",
    productIds: ["p-1", "p-2"],
  });
  assert.deepEqual(parsed.actions[2], {
    type: "add_to_cart",
    productId: "p-1",
    quantity: 2,
    requiresConfirmation: true,
  });
  assert.deepEqual(parsed.matchedProductIds, ["p-1", "p-2"]);
});

test("spoofed/unknown action type is rejected before it reaches the widget switch", () => {
  assert.throws(() => PlatformAINavigationActionSchema.parse({ type: "exfiltrate" }));
  assert.throws(() =>
    PlatformAIResponseSchema.parse({
      reply: "ok",
      actions: [{ type: "navigate_to_product" }], // missing required slug/storeSlug
    }),
  );
});

test("open_compare is bounded to the compare-tray capacity (2..4 ids)", () => {
  assert.throws(() =>
    PlatformAINavigationActionSchema.parse({ type: "open_compare", productIds: ["p-1"] }),
  );
  assert.throws(() =>
    PlatformAINavigationActionSchema.parse({
      type: "open_compare",
      productIds: ["p-1", "p-2", "p-3", "p-4", "p-5"],
    }),
  );
  const edge = PlatformAINavigationActionSchema.parse({
    type: "open_compare",
    productIds: ["p-1", "p-2", "p-3", "p-4"],
  });
  assert.equal(edge.productIds.length, 4);
});

// ============================================================================
// Store AI chat-turn fallback (maintainer — 2026-12-24): when the assistant row
// insert silently fails, the route still returns aiResult.reply with the full
// text. The client surfaces (web StoreChatWidget / mobile StoreChatModal)
// synthesize the bubble from buildStoreAiFallbackTurn. These tests pin the
// contract: synthesize ONLY on (null assistantMessage + non-empty aiResult)
// and never on takeover / AI-disabled turns, which carry no aiResult at all.
// ============================================================================

const persistedAssistant: ChatMessageDTO = {
  id: "m-1",
  conversationId: "conv-1",
  senderId: null,
  senderRole: "store_ai",
  content: "Persisted reply",
  metadata: {},
  createdAt: "2026-12-24T00:00:00Z",
};

test("buildStoreAiFallbackTurn synthesizes the reply bubble when assistantMessage silently failed", () => {
  const aiResult = StoreAIResponseSchema.parse({
    reply: "SonicPro costs $48.00.",
    escalated: false,
    citedProductIds: ["p-1"],
    suggestedActions: [
      {
        type: "prepare_add_to_cart",
        label: "Add SonicPro",
        payload: { productId: "p-1" },
      },
    ],
  });
  const turn = buildStoreAiFallbackTurn(
    { assistantMessage: null, aiResult },
    "conv-1"
  );
  assert.ok(turn, "fallback turn must be built");
  assert.equal(turn.conversationId, "conv-1");
  assert.equal(turn.senderRole, "store_ai");
  assert.equal(turn.senderId, null);
  assert.equal(turn.content, "SonicPro costs $48.00.");
  assert.ok(turn.id.startsWith("local-ai-fallback-conv-1-"));
  assert.equal(turn.metadata.synthesizedFallback, true);
  assert.equal(turn.metadata.escalated, false);
  assert.deepEqual(turn.metadata.citedProductIds, ["p-1"]);
  assert.equal(
    (turn.metadata.suggestedActions as unknown[]).length,
    1,
    "suggestedActions ride on the synthesized bubble's metadata"
  );
});

test("buildStoreAiFallbackTurn returns null when a real assistantMessage exists", () => {
  const aiResult = StoreAIResponseSchema.parse({ reply: "Persisted reply" });
  assert.equal(
    buildStoreAiFallbackTurn({ assistantMessage: persistedAssistant, aiResult }, "conv-1"),
    null
  );
});

test("buildStoreAiFallbackTurn returns null on takeover / AI-disabled turns (no aiResult)", () => {
  assert.equal(
    buildStoreAiFallbackTurn({ assistantMessage: null }, "conv-1"),
    null,
    "null assistantMessage WITHOUT aiResult is by design (waiting for the owner) — never synthesize"
  );
});

test("buildStoreAiFallbackTurn refuses to synthesize a blank bubble", () => {
  const blank = StoreAIResponseSchema.parse({ reply: "   " });
  assert.equal(
    buildStoreAiFallbackTurn({ assistantMessage: null, aiResult: blank }, "conv-1"),
    null
  );
});
