import test from 'node:test';
import assert from 'node:assert/strict';
import { SellerAIPlannedMutationSchema } from '@easyshop/shared';
import {
  PLANNED_KIND_LABEL,
  buildSellerAiApplyPayload,
  pluralizePlannedChanges,
} from './seller-ai-confirm-helpers';

test('PLANNED_KIND_LABEL covers exactly the shared planned-mutation kinds', () => {
  // Drift-proof contract: if a mutation kind is added to the shared schema,
  // this fails until the web label map (and the panel rendering) covers it.
  const sharedKinds = SellerAIPlannedMutationSchema.shape.kind.options.map((k) => String(k));
  assert.deepEqual([...sharedKinds].sort(), [...Object.keys(PLANNED_KIND_LABEL)].sort());
});

test('PLANNED_KIND_LABEL mirrors the mobile SellerAIConfirmSheet tokens', () => {
  assert.equal(PLANNED_KIND_LABEL.ast_update, 'SITE');
  assert.equal(PLANNED_KIND_LABEL.discount_create, 'PROMO');
  assert.equal(PLANNED_KIND_LABEL.product_create, 'PRODUCT');
  assert.equal(PLANNED_KIND_LABEL.product_update, 'PRODUCT');
});

test('pluralizePlannedChanges singular/plural reads naturally', () => {
  assert.equal(pluralizePlannedChanges(0), '0 changes');
  assert.equal(pluralizePlannedChanges(1), '1 change');
  assert.equal(pluralizePlannedChanges(3), '3 changes');
});

test('buildSellerAiApplyPayload flips applyMutations and preserves message + history byte-parity', () => {
  const plan = {
    message: 'Raise the AeroPress price to $42',
    history: [
      { role: 'user' as const, content: 'hi' },
      { role: 'assistant' as const, content: 'Hello!' },
    ],
  };
  const payload = buildSellerAiApplyPayload(plan);
  assert.deepEqual(payload, {
    message: plan.message,
    applyMutations: true,
    history: plan.history,
  });
});

test('buildSellerAiApplyPayload copies the history array — later chat edits cannot leak into a pending apply', () => {
  const turn = { role: 'user' as const, content: 'original' };
  const payload = buildSellerAiApplyPayload({ message: 'm', history: [turn] });
  const payloadTurn = payload.history[0];
  assert.ok(payloadTurn, 'payload must carry the history copy');
  payloadTurn.content = 'MUTATED';
  assert.equal(turn.content, 'original');
  assert.notEqual(payload.history[0], turn);
});
