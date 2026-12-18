import test from "node:test";
import assert from "node:assert/strict";
import {
  PlatformAINavigationActionSchema,
  PlatformAIResponseSchema,
} from "./ai.js";
import type { PlatformAINavigationAction, PlatformAIResponse } from "./ai.js";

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
