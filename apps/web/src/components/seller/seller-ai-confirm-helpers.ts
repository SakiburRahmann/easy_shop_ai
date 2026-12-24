import { type SellerAIPlannedMutation } from '@easyshop/shared';

/**
 * Web confirm-gate helpers for the Seller Assistant (register AI-06, slice 2).
 *
 * The web panel used to post `applyMutations: true` directly — the same
 * instant-write hazard the mobile app fixed with SellerAIConfirmSheet
 * (audit D7): one prompt could silently edit the storefront draft, create
 * promo codes, add or now UPDATE products. The web flow mirrors the mobile
 * precedent: dry-run first (`applyMutations: false`), review the returned
 * `plannedMutations` in an inline panel, apply ONLY on explicit confirm.
 * These helpers keep the pure, DOM-free pieces of that contract so they can
 * be unit-tested without rendering the studio.
 */

/**
 * Badge labels for planned-mutation kinds — mirrors the mobile
 * SellerAIConfirmSheet `PLANNED_KIND_LABEL` map token-for-token so both
 * surfaces read alike. `Record<SellerAIPlannedMutation['kind'], string>`
 * makes the compiler enforce a label for every shared kind, so a future
 * mutation kind cannot ship without one.
 */
export const PLANNED_KIND_LABEL: Record<SellerAIPlannedMutation['kind'], string> = {
  ast_update: 'SITE',
  discount_create: 'PROMO',
  product_create: 'PRODUCT',
  product_update: 'PRODUCT',
};

/** "1 change" / "3 changes" — singular/plural line used by the review panel. */
export function pluralizePlannedChanges(count: number): string {
  return `${count} ${count === 1 ? 'change' : 'changes'}`;
}

export type SellerAiChatTurn = { role: 'user' | 'assistant'; content: string };

export type SellerAiPendingPlan = {
  /** The exact seller message that produced the plan (re-sent on apply). */
  message: string;
  planned: SellerAIPlannedMutation[];
  /**
   * The chat history the dry-run saw, snapshotted at plan time. Re-sending
   * the same message AND the same history keeps the apply re-plan as close
   * as the API allows to the plan the seller actually reviewed.
   */
  history: SellerAiChatTurn[];
};

/**
 * Payload for the APPLY step: byte-parity with the dry-run request except
 * for `applyMutations: true`. The history array is copied, so later chat
 * mutations can never leak into a pending apply.
 */
export function buildSellerAiApplyPayload(plan: {
  message: string;
  history: SellerAiChatTurn[];
}): { message: string; applyMutations: true; history: SellerAiChatTurn[] } {
  return {
    message: plan.message,
    applyMutations: true,
    history: plan.history.map((turn) => ({ role: turn.role, content: turn.content })),
  };
}
