import { z } from 'zod';
import type { ChatMessageDTO } from './types.js';

// ============================================================================
// PLATFORM AI (Customer Marketplace Assistant + Multimodal + Direct Nav)
// ============================================================================
export const PlatformAINavigationActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('navigate_to_product'),
    productId: z.string(),
    slug: z.string(),
    storeSlug: z.string(),
  }),
  z.object({
    type: z.literal('navigate_to_search'),
    query: z.string().optional(),
    categoryId: z.string().optional(),
    subcategoryId: z.string().optional(),
    maxPriceCents: z.number().int().nonnegative().optional(),
    minPriceCents: z.number().int().nonnegative().optional(),
    sort: z.enum(['relevance', 'best_selling', 'price_asc', 'price_desc', 'top_rated', 'newest']).optional(),
  }),
  z.object({
    type: z.literal('navigate_to_stores'),
    query: z.string().optional(),
    categoryId: z.string().optional(),
    subcategoryId: z.string().optional(),
    sort: z.enum(['featured', 'top_rated', 'most_followed', 'best_selling', 'newest']).optional(),
  }),
  z.object({
    type: z.literal('navigate_to_store'),
    storeId: z.string(),
    storeSlug: z.string(),
  }),
  z.object({
    type: z.literal('add_to_cart'),
    productId: z.string(),
    variantId: z.string().optional(),
    quantity: z.number().int().positive().default(1),
    requiresConfirmation: z.boolean().default(true),
  }),
  z.object({
    type: z.literal('open_cart'),
  }),
  z.object({
    type: z.literal('open_compare'),
    productIds: z.array(z.string()).min(2).max(4),
  }),
  z.object({
    type: z.literal('show_message'),
    text: z.string(),
  }),
]);

export const PlatformAIRequestSchema = z.object({
  message: z.string().min(1).max(2000),
  imageBase64: z.string().max(6_000_000).optional(),
  imageMimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(2000) }))
    .max(20)
    .default([]),
});

export const PlatformAIResponseSchema = z.object({
  reply: z.string(),
  actions: z.array(PlatformAINavigationActionSchema).default([]),
  matchedProductIds: z.array(z.string()).default([]),
  matchedStoreIds: z.array(z.string()).default([]),
});

// ============================================================================
// STORE AI (Per-Store Concierge + Escalation / Handoff)
// ============================================================================
export const StoreAISuggestedActionSchema = z.object({
  type: z.enum(['view_product', 'prepare_add_to_cart', 'request_human_handoff', 'apply_discount']),
  label: z.string(),
  payload: z.record(z.string(), z.unknown()).default({}),
  requiresConfirmation: z.boolean().default(true),
});

export const StoreAIResponseSchema = z.object({
  reply: z.string(),
  escalated: z.boolean().default(false),
  escalationReason: z.string().optional(),
  suggestedActions: z.array(StoreAISuggestedActionSchema).default([]),
  citedProductIds: z.array(z.string()).default([]),
});

// ============================================================================
// SELLER AI (Dashboard Assistant + Direct Visual AST & Catalog Mutations)
// ============================================================================
export const SellerAIRequestSchema = z.object({
  message: z.string().min(1).max(4000),
  applyMutations: z.boolean().default(true),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(2000) }))
    .max(20)
    .default([]),
});

export const SellerAIAppliedChangeSchema = z.object({
  kind: z.enum([
    'ast_updated',
    'section_added',
    'section_updated',
    'section_removed',
    'sections_reordered',
    'theme_updated',
    'discount_created',
    'product_created',
    'product_updated',
    'analytics_summary',
  ]),
  summary: z.string(),
  data: z.record(z.string(), z.unknown()).optional(),
});

/**
 * A state-changing action the Seller Assistant AI PROPOSES but has not applied.
 * Returned only for dry-run requests (`applyMutations: false`) so clients can
 * render an explicit confirm step before mutations touch real rows
 * (charter requirement: state-changing AI tools require user confirmation).
 */
export const SellerAIPlannedMutationSchema = z.object({
  kind: z.enum(['ast_update', 'discount_create', 'product_create', 'product_update']),
  summary: z.string(),
  data: z.record(z.string(), z.unknown()).optional(),
});

export const SellerAIResponseSchema = z.object({
  reply: z.string(),
  appliedChanges: z.array(SellerAIAppliedChangeSchema).default([]),
  /** Present only in dry-run responses when the planner proposes mutations. */
  plannedMutations: z.array(SellerAIPlannedMutationSchema).optional(),
  updatedDraftAst: z.unknown().optional(),
});

export type PlatformAINavigationAction = z.infer<typeof PlatformAINavigationActionSchema>;
export type PlatformAIRequest = z.infer<typeof PlatformAIRequestSchema>;
export type PlatformAIResponse = z.infer<typeof PlatformAIResponseSchema>;
export type StoreAISuggestedAction = z.infer<typeof StoreAISuggestedActionSchema>;
export type StoreAIResponse = z.infer<typeof StoreAIResponseSchema>;
export type SellerAIRequest = z.infer<typeof SellerAIRequestSchema>;
export type SellerAIResponse = z.infer<typeof SellerAIResponseSchema>;
export type SellerAIPlannedMutation = z.infer<typeof SellerAIPlannedMutationSchema>;

// ============================================================================
// STORE AI CHAT TURN — client-side fallback for the silent assistant-insert
// failure path (both customer surfaces render the reply from aiResult).
// ============================================================================

/**
 * Shape of `POST /stores/:id/chat/messages` responses consumed by the web
 * StoreChatWidget and the mobile StoreChatModal. `aiResult` is present only
 * on the AI-answer path (takeover / AI-disabled turns return no aiResult),
 * and its `reply` is always a usable non-empty string — the route swaps in
 * STORE_AI_EMPTY_REPLY_FALLBACK / STORE_AI_ERROR_REPLY when generation fails.
 */
export interface StoreAiChatTurnResult {
  conversation: { id: string };
  messages?: ChatMessageDTO[];
  userMessage?: ChatMessageDTO | null;
  assistantMessage?: ChatMessageDTO | null;
  aiResult?: StoreAIResponse;
}

/**
 * Builds a client-local assistant bubble from `aiResult.reply` when the API
 * returned the turn WITHOUT a persisted assistantMessage. This happens when
 * the assistant row insert silently fails (transient Supabase anomaly): the
 * reply text still travels in `aiResult.reply`, but nothing was written to
 * `chat_messages`, so without this bubble the customer sees their own message
 * and silence — on web the 5s poll cannot recover it and on mobile realtime
 * never fires for a row that does not exist.
 *
 * Returns null whenever a real assistantMessage exists (nothing to synthesize)
 * or when there is no aiResult (takeover / AI-disabled turns must stay silent —
 * their `assistantMessage: null` is by design, e.g. "waiting for the owner").
 */
export function buildStoreAiFallbackTurn(
  response: Pick<StoreAiChatTurnResult, 'assistantMessage' | 'aiResult'>,
  conversationId: string
): ChatMessageDTO | null {
  const ai = response.aiResult;
  const reply = typeof ai?.reply === 'string' ? ai.reply.trim() : '';
  if (!reply || response.assistantMessage) return null;
  return {
    id: `local-ai-fallback-${conversationId}-${Date.now()}`,
    conversationId,
    senderId: null,
    senderRole: 'store_ai',
    content: reply,
    metadata: {
      // Marker lets the web poll preserve the synthesized row across full-list
      // refreshes without altering union semantics for server rows.
      synthesizedFallback: true,
      escalated: ai?.escalated ?? false,
      citedProductIds: ai?.citedProductIds ?? [],
      suggestedActions: ai?.suggestedActions ?? [],
    },
    createdAt: new Date().toISOString(),
  };
}
