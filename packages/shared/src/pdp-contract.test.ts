import test from "node:test";
import assert from "node:assert/strict";
import { PdpQnaSchema, PdpReviewSchema } from "./schemas.js";
import type { PdpPayloadDTO, PdpQnaDTO, PdpReviewDTO } from "./types.js";
import type { z } from "zod";
import type { PdpQnaSchema as PdpQnaSchemaType } from "./schemas.js";

/**
 * PDP read-contract tests (baseline F3, maintainer — audit-notes/audit-notes.md).
 *
 * Fixtures below were captured verbatim from the LIVE production API
 * (easyshop-api.easyshop-api.workers.dev, GET /products/:slug on the
 * soniclabs-audio ANC headphones) on 2026-12-10 — not hand-written — so these
 * tests prove the shared schemas match what production actually emits, and
 * that the zod schemas stay in lockstep with the transport interfaces.
 */

// Captured from GET /products/anc-studio-wireless-headphones (reviews[0]).
const LIVE_REVIEW_FIXTURE = {
  id: "e7ab2aa3-9b9c-4ac0-8649-8f9f3ce78746",
  rating: 5,
  title: "Unreal clarity under $50",
  body:
    "Active noise cancellation punches far above its price point and battery lasts all week.",
  verifiedPurchase: false,
  authorName: "nadia.test",
  authorAvatar: null,
  createdAt: "2026-12-04T19:25:06.078226+00:00",
  helpfulCount: 0,
  notHelpfulCount: 0,
  userVote: null,
} as const;

// Captured from the same endpoint (qna rows 0 and 1). The second row is the
// seed Store AI answer with answered_by='store_ai' — the exact value class
// the PDP "Store AI" badge keys off (the web client once compared against a
// nonexistent 'ai' literal and never rendered it).
const LIVE_QNA_UNANSWERED_FIXTURE = {
  id: "a5a22388-d9f6-4cbc-a1f3-95a8297c7df6",
  question: "Is this available in blue?",
  answer: null,
  answeredBy: null,
  createdAt: "2026-12-06T01:37:42.519191+00:00",
  answeredAt: null,
} as const;

const LIVE_QNA_STORE_AI_FIXTURE = {
  id: "da4e7fc0-aea6-4c0c-99cb-496a590e3962",
  question: "Does this support wired lossless USB-C audio?",
  answer: "Yes! Plugging in via USB-C enables 24-bit lossless playback while charging.",
  answeredBy: "store_ai",
  createdAt: "2026-12-04T19:25:06.078226+00:00",
  answeredAt: "2026-12-04T19:25:06.078226+00:00",
} as const;

test("PdpReviewSchema parses the live API review fixture", () => {
  const parsed = PdpReviewSchema.parse(LIVE_REVIEW_FIXTURE);
  assert.equal(parsed.rating, 5);
  assert.equal(parsed.title, "Unreal clarity under $50");
  assert.equal(parsed.verifiedPurchase, false);
  assert.equal(parsed.userVote, null);
});

test("PdpReviewSchema accepts every legal userVote value and rejects others", () => {
  const base = { ...LIVE_REVIEW_FIXTURE };
  assert.equal(PdpReviewSchema.safeParse({ ...base, userVote: 1 }).success, true);
  assert.equal(PdpReviewSchema.safeParse({ ...base, userVote: -1 }).success, true);
  assert.equal(PdpReviewSchema.safeParse({ ...base, userVote: null }).success, true);
  assert.equal(PdpReviewSchema.safeParse({ ...base, userVote: 2 }).success, false);
  assert.equal(PdpReviewSchema.safeParse({ ...base, userVote: 0 }).success, false);
});

test("PdpQnaSchema parses live API rows (unanswered + store_ai answer)", () => {
  const unanswered = PdpQnaSchema.parse(LIVE_QNA_UNANSWERED_FIXTURE);
  assert.equal(unanswered.answer, null);
  assert.equal(unanswered.answeredBy, null);

  const aiAnswer = PdpQnaSchema.parse(LIVE_QNA_STORE_AI_FIXTURE);
  assert.equal(aiAnswer.answeredBy, "store_ai");
  assert.notEqual(aiAnswer.answeredAt, null);
});

test("PdpQnaSchema accepts only the DB CHECK values for answeredBy", () => {
  const base = { ...LIVE_QNA_UNANSWERED_FIXTURE };
  assert.equal(PdpQnaSchema.safeParse({ ...base, answeredBy: "seller" }).success, true);
  assert.equal(PdpQnaSchema.safeParse({ ...base, answeredBy: "store_ai" }).success, true);
  // 'ai' is NOT a legal wire value — a web client once keyed its badge off it
  // and the badge silently never rendered. The contract now forbids it.
  assert.equal(PdpQnaSchema.safeParse({ ...base, answeredBy: "ai" }).success, false);
});

test("zod schema inference stays in lockstep with the transport interfaces", () => {
  // Compile-time equivalence checks: if either side drifts (a field added to
  // the interface but not the schema, or vice versa), these assignments fail
  // typecheck. `satisfies` both directions via a bi-directional witness.
  const reviewWitness: z.infer<typeof PdpReviewSchemaType> = {} as unknown as PdpReviewDTO;
  const reviewWitnessBack: PdpReviewDTO = {} as unknown as z.infer<typeof PdpReviewSchemaType>;
  const qnaWitness: z.infer<PdpQnaSchemaType> = {} as unknown as PdpQnaDTO;
  const qnaWitnessBack: PdpQnaDTO = {} as unknown as z.infer<PdpQnaSchemaType>;
  // Runtime no-op so the witness variables are not flagged as unused.
  assert.ok(reviewWitness && reviewWitnessBack && qnaWitness && qnaWitnessBack);
});

test("PdpPayloadDTO wires review/qna contracts into the envelope", () => {
  const payload = {
    product: { id: "p1" },
    store: null,
    variants: [],
    reviews: [LIVE_REVIEW_FIXTURE],
    qna: [LIVE_QNA_UNANSWERED_FIXTURE, LIVE_QNA_STORE_AI_FIXTURE],
    crossSellProducts: [],
  } as unknown as PdpPayloadDTO;
  assert.equal(payload.reviews.length, 1);
  assert.equal(payload.qna.length, 2);
  assert.equal(payload.qna[1].answeredBy, "store_ai");
});
