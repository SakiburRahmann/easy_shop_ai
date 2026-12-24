import { Type } from '@google/genai';
import { Hono } from 'hono';
import {
  SendChatMessageSchema,
  StoreAIResponseSchema,
} from '@easyshop/shared';
import { createAIProvider } from '../lib/ai/provider.js';
import {
  buildCompactStoreCatalogForAi,
  buildMinimizedOrdersForAi,
  buildStoreAiSystemPrompt,
  detectHumanHandoffRequest,
  normalizeStoreAiCapabilities,
  wrapUntrustedAiData,
} from '../lib/ai/tools.js';
import {
  isUsableStoreAiReply,
  looksLikeAiContextEcho,
  looksLikeRawJsonFragment,
  parseStructuredAiJson,
  sanitizePlainTextAiReply,
  unwrapSchemaEchoReply,
  STORE_AI_EMPTY_REPLY_FALLBACK,
  STORE_AI_ERROR_REPLY,
} from '../lib/ai-route-helpers.js';
import { isValidUuid } from '../lib/cart-checkout-policy.js';
import { ApiError, jsonOk, parseJsonBody } from '../lib/errors.js';
import { mapChatConversationRow, mapChatMessageRow } from '../lib/mappers.js';
import { createAdminClient } from '../lib/supabase.js';
import type { AppEnv } from '../lib/types.js';
import { chatIdentity } from '../lib/chat-identity.js';
import { chatViewLimiter, storeChatLimiter } from '../middleware/limiters.js';

export const chatRoutes = new Hono<AppEnv>();

const StoreAiStructuredSchema = {
  type: Type.OBJECT,
  properties: {
    reply: { type: Type.STRING },
    escalated: { type: Type.BOOLEAN },
    escalationReason: { type: Type.STRING },
    citedProductIds: { type: Type.ARRAY, items: { type: Type.STRING } },
    suggestedActionProductId: { type: Type.STRING },
    suggestedActionLabel: { type: Type.STRING },
  },
  required: ['reply', 'escalated'],
};

interface ChatIdentity {
  userId: string | null;
  guestToken: string | null;
}

async function getOrCreateConversation(admin: ReturnType<typeof createAdminClient>, storeId: string, identity: ChatIdentity) {
  const base = admin
    .from('chat_conversations')
    .select('*, stores(id, name, slug)')
    .eq('store_id', storeId);
  const { data: existing } = await (identity.userId
    ? base.eq('customer_id', identity.userId)
    : base.eq('guest_token', identity.guestToken ?? '')
  ).maybeSingle();

  if (existing) return existing;

  const { data: created, error } = await admin
    .from('chat_conversations')
    .insert({
      store_id: storeId,
      ...(identity.userId
        ? { customer_id: identity.userId }
        : { guest_token: identity.guestToken }),
      mode: 'ai',
    })
    .select('*, stores(id, name, slug)')
    .single();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  // Welcome message from Store AI
  await admin.from('chat_messages').insert({
    conversation_id: created.id,
    sender_role: 'store_ai',
    content: 'Hi! Welcome to our store. Ask me about products, sizing, stock, discounts, or your orders—or request a human owner anytime.',
  });

  return created;
}

chatRoutes.get('/stores/:storeId/chat', chatIdentity, chatViewLimiter.middleware, async (c) => {
  const storeId = c.req.param('storeId');
  if (!isValidUuid(storeId)) throw new ApiError(400, 'INVALID_STORE_ID', 'Invalid store ID');
  const identity: ChatIdentity = { userId: c.get('userId') ?? null, guestToken: c.get('guestToken') ?? null };
  const admin = createAdminClient(c.env);

  const { data: store } = await admin
    .from('stores')
    .select('id, name, slug, status')
    .eq('id', storeId)
    .maybeSingle();
  if (!store) throw new ApiError(404, 'STORE_NOT_FOUND', 'Store not found');
  if (store.status !== 'active') throw new ApiError(409, 'STORE_UNAVAILABLE', 'This store is currently unavailable');

  const conv = await getOrCreateConversation(admin, storeId, identity);

  await admin
    .from('chat_conversations')
    .update({ unread_by_customer: 0 })
    .eq('id', conv.id);

  const [{ data: messages }, { data: aiConfig }] = await Promise.all([
    admin
      .from('chat_messages')
      .select('*')
      .eq('conversation_id', conv.id)
      .order('created_at', { ascending: true })
      .limit(100),
    admin.from('store_ai_configs').select('*').eq('store_id', storeId).maybeSingle(),
  ]);

  return jsonOk(c, {
    conversation: mapChatConversationRow(conv),
    messages: (messages ?? []).map(mapChatMessageRow),
    storeAiConfig: aiConfig
      ? {
          enabled: Boolean(aiConfig.enabled),
          personaName: aiConfig.persona_name,
          tone: aiConfig.tone,
        }
      : { enabled: true, personaName: 'Store Concierge', tone: 'warm, helpful, concise' },
  });
});

chatRoutes.post('/stores/:storeId/chat/messages', chatIdentity, storeChatLimiter.middleware, async (c) => {
  const storeId = c.req.param('storeId');
  if (!isValidUuid(storeId)) throw new ApiError(400, 'INVALID_STORE_ID', 'Invalid store ID');
  const identity: ChatIdentity = { userId: c.get('userId') ?? null, guestToken: c.get('guestToken') ?? null };
  const body = await parseJsonBody(c, SendChatMessageSchema);

  // requirement 2026-12-07 02:19: talking to the STORE AI is open to
  // guests, but reaching the HUMAN store owner requires a signed-in account
  // (otherwise anonymous visitors can page sellers at will). Guests keep
  // full AI-chat access; only the handoff is gated — and it is gated BEFORE
  // any database work so anonymous paging attempts never write anything.
  const wantsHumanEarly = Boolean(body.requestHuman) || detectHumanHandoffRequest(body.content);
  if (wantsHumanEarly && !identity.userId) {
    throw new ApiError(
      401,
      'CHAT_HUMAN_LOGIN_REQUIRED',
      'Create a free account (or sign in) to talk with the store owner. AI chat stays available without an account.'
    );
  }

  const admin = createAdminClient(c.env);

  const { data: store } = await admin
    .from('stores')
    .select('id, owner_id, name, slug, description, currency, status')
    .eq('id', storeId)
    .maybeSingle();
  if (!store) throw new ApiError(404, 'STORE_NOT_FOUND', 'Store not found');
  if (store.status !== 'active') throw new ApiError(409, 'STORE_UNAVAILABLE', 'This store is currently unavailable');

  const conv = await getOrCreateConversation(admin, storeId, identity);
  const nowIso = new Date().toISOString();

  // Save customer message
  const { data: customerMsg, error: msgErr } = await admin
    .from('chat_messages')
    .insert({
      conversation_id: conv.id,
      sender_id: identity.userId,
      sender_role: 'customer',
      content: body.content,
    })
    .select('*')
    .single();
  if (msgErr) throw new ApiError(500, 'DB_ERROR', msgErr.message);

  const wantsHuman = body.requestHuman || detectHumanHandoffRequest(body.content);

  if (wantsHuman) {
    const reason = body.requestHuman
      ? 'Customer clicked Talk to Human Owner'
      : 'Customer asked to speak with a human representative';

    // requirement 2026-12-07 02:19: "the ai shouldn't stop automatically
    // the moment they click chat with the owner. The owner should be the one
    // who pauses ai chat." Requesting the human therefore only NOTIFIES the
    // seller (unread + notification) — the conversation stays in AI mode and
    // the AI keeps answering until the owner presses Take Over in the
    // dashboard (POST .../takeover), which is the only customer-visible path
    // that still flips the mode.
    const { data: updatedConv } = await admin
      .from('chat_conversations')
      .update({
        unread_by_seller: Number(conv.unread_by_seller ?? 0) + 1,
        last_message_at: nowIso,
      })
      .eq('id', conv.id)
      .select('*, stores(id, name, slug)')
      .single();

    const { data: sysMsg } = await admin
      .from('chat_messages')
      .insert({
        conversation_id: conv.id,
        sender_role: 'system',
        content:
          'I\u2019ve let the store owner know you\u2019d like to talk with them \u2014 they\u2019ll see your message shortly. Meanwhile I can keep helping with anything about the catalog, orders, or shipping.',
        metadata: { humanRequested: true, reason },
      })
      .select('*')
      .single();

    await admin.from('notifications').insert({
      user_id: store.owner_id,
      store_id: store.id,
      type: 'human_chat_requested',
      title: `Human chat requested in ${store.name}`,
      body: body.content.slice(0, 140),
      link: `/seller?tab=chats&storeId=${store.id}&conversationId=${conv.id}`,
      metadata: { conversationId: conv.id },
    });

    return jsonOk(c, {
      userMessage: mapChatMessageRow(customerMsg),
      assistantMessage: sysMsg ? mapChatMessageRow(sysMsg) : null,
      conversation: mapChatConversationRow(updatedConv ?? conv),
      escalated: false,
    });
  }

  // If already in human takeover mode, just notify seller and do not invoke AI
  if (conv.mode === 'human') {
    const { data: updatedConv } = await admin
      .from('chat_conversations')
      .update({
        unread_by_seller: Number(conv.unread_by_seller ?? 0) + 1,
        last_message_at: nowIso,
      })
      .eq('id', conv.id)
      .select('*, stores(id, name, slug)')
      .single();

    await admin.from('notifications').insert({
      user_id: store.owner_id,
      store_id: store.id,
      type: 'customer_chat_message',
      title: `New message in ${store.name}`,
      body: body.content.slice(0, 140),
      link: `/seller?tab=chats&storeId=${store.id}&conversationId=${conv.id}`,
      metadata: { conversationId: conv.id },
    });

    return jsonOk(c, {
      userMessage: mapChatMessageRow(customerMsg),
      assistantMessage: null,
      conversation: mapChatConversationRow(updatedConv ?? conv),
      escalated: false,
    });
  }

  // Check store AI config first so disabled stores route directly to owner
  // notifications + customer notice without needlessly pulling AI context.
  const { data: aiConfig } = await admin
    .from('store_ai_configs')
    .select('*')
    .eq('store_id', storeId)
    .maybeSingle();

  if (aiConfig && aiConfig.enabled === false) {
    const { data: updatedConv } = await admin
      .from('chat_conversations')
      .update({
        mode: 'human',
        unread_by_seller: Number(conv.unread_by_seller ?? 0) + 1,
        last_message_at: nowIso,
      })
      .eq('id', conv.id)
      .select('*, stores(id, name, slug)')
      .single();

    const { data: sysMsg } = await admin
      .from('chat_messages')
      .insert({
        conversation_id: conv.id,
        sender_role: 'system',
        content:
          'Automated Store AI is currently paused for this store. Your message has been delivered to the store owner.',
        metadata: { aiDisabled: true },
      })
      .select('*')
      .single();

    try {
      await admin.from('notifications').insert({
        user_id: store.owner_id,
        store_id: store.id,
        type: 'customer_chat_message',
        title: `New message in ${store.name}`,
        body: body.content.slice(0, 140),
        link: `/seller?tab=chats&storeId=${store.id}&conversationId=${conv.id}`,
        metadata: { conversationId: conv.id },
      });
    } catch {
      // Best-effort seller notification.
    }

    return jsonOk(c, {
      userMessage: mapChatMessageRow(customerMsg),
      assistantMessage: sysMsg ? mapChatMessageRow(sysMsg) : null,
      conversation: mapChatConversationRow(updatedConv ?? conv),
      escalated: false,
    });
  }

  const capabilities = normalizeStoreAiCapabilities(aiConfig?.capabilities);

  // Invoke Store AI with compact catalog, discounts, capability-scoped orders, and config
  const [{ data: products }, { data: discounts }, { data: orders }, { data: recentMsgs }] =
    await Promise.all([
      admin
        .from('products')
        .select('id, slug, title, brand, price_cents, stock_qty, track_inventory, fulfillment_type, service_slots, wholesale_tiers, description, product_variants(id, title, price_cents, stock_qty)')
        .eq('store_id', storeId)
        .eq('status', 'active')
        .limit(40),
      admin
        .from('discounts')
        .select('code, description, type, value, min_order_cents, expires_at')
        .eq('store_id', storeId)
        .eq('is_active', true),
      // Respect seller's checkOrderStatus toggle and never leak guest order context.
      identity.userId && capabilities.checkOrderStatus
        ? admin
            .from('orders')
            .select('order_number, status, total_cents, tracking_number, created_at')
            .eq('store_id', storeId)
            .eq('customer_id', identity.userId)
            .order('created_at', { ascending: false })
            .limit(10)
        : Promise.resolve({ data: [] }),
      admin
        .from('chat_messages')
        .select('sender_role, content')
        .eq('conversation_id', conv.id)
        .order('created_at', { ascending: false })
        .limit(10),
    ]);

  const systemPrompt = buildStoreAiSystemPrompt({
    storeName: store.name,
    storeDescription: store.description,
    personaName: aiConfig?.persona_name ?? 'Store Concierge',
    tone: aiConfig?.tone ?? 'warm, helpful, concise',
    systemRules: aiConfig?.system_rules ?? '',
    faqs: Array.isArray(aiConfig?.faqs) ? aiConfig.faqs : [],
    capabilities,
  });

  const compactCatalog = buildCompactStoreCatalogForAi(products ?? [], {
    includeStock: capabilities.checkStock,
  });
  const minimizedOrders = capabilities.checkOrderStatus
    ? buildMinimizedOrdersForAi(orders ?? [])
    : [];

  const liveContext = [
    systemPrompt,
    `STORE CURRENCY: ${store.currency ?? 'USD'}`,
    `STORE CATALOG:\n${wrapUntrustedAiData('store_catalog', JSON.stringify(compactCatalog))}`,
    `ACTIVE DISCOUNTS:\n${wrapUntrustedAiData('active_discounts', JSON.stringify(discounts ?? []))}`,
    capabilities.checkOrderStatus
      ? `CUSTOMER ORDERS IN THIS STORE:\n${wrapUntrustedAiData('customer_orders', JSON.stringify(minimizedOrders))}`
      : 'CUSTOMER ORDERS IN THIS STORE:\nOrder-status lookup capability is DISABLED by the store owner.',
  ].join('\n\n');

  const history = (recentMsgs ?? [])
    .slice(1)
    .reverse()
    .map((m) => ({
      role: (m.sender_role === 'customer' ? 'user' : 'assistant') as 'user' | 'assistant',
      content: String(m.content),
    }));

  const aiParsed = {
    // Honest fallback (maintainer finding 2026-12-11): the old default claimed "I am
    // forwarding your question to the store owner" even in the empty-reply path
    // where NOTHING is forwarded and NO seller notification is sent — violating
    // the Store AI's own rule 4 and the owner's anti-slop directive. See
    // STORE_AI_EMPTY_REPLY_FALLBACK in lib/ai-route-helpers.ts.
    reply: STORE_AI_EMPTY_REPLY_FALLBACK,
    escalated: false,
    escalationReason: undefined as string | undefined,
    citedProductIds: [] as string[],
    suggestedActions: [] as Array<{
      type: 'view_product' | 'prepare_add_to_cart' | 'request_human_handoff' | 'apply_discount';
      label: string;
      payload: Record<string, unknown>;
      requiresConfirmation: boolean;
    }>,
  };

  try {
    const provider = createAIProvider(c.env);
    const buildInput = () => ({
      systemInstruction: liveContext,
      prompt: body.content,
      history,
      responseSchema: StoreAiStructuredSchema,
      routeTag: 'store-chat',
    });
    const validProductIds = new Set((products ?? []).map((p) => p.id));
    let accepted: Record<string, unknown> | null = null;
    // Bounded attempt loop: at most 2 generations (1 retry) per message. A
    // generation is only accepted when it yields a usable, non-echo reply —
    // degenerate generations (empty, unparsable, or a verbatim echo of the
    // live context) are transient model behavior; retrying once usually
    // recovers, and the honest fallback below never leaks or lies. Bounded
    // to respect the owner's global AI-budget concern.
    for (let attempt = 0; attempt < 2 && !accepted; attempt++) {
      const aiRes = await provider.generateStructured(buildInput());
      let parsedRaw = parseStructuredAiJson(aiRes.text);
      // Plain-text replies (model ignored the JSON schema) still become the
      // reply — BUT never a verbatim context echo or truncated JSON fragment.
      if (!parsedRaw) {
        const plain = sanitizePlainTextAiReply(aiRes.text);
        if (plain) {
          parsedRaw = { reply: plain };
        }
      } else {
        // Schema-echo recovery (maintainer production RCA 2026-12-10): the fallback
        // model sometimes fills the schema TEMPLATE — a valid JSON object whose
        // real reply sits in `properties.reply`. The plain-text fallback above
        // is skipped precisely because this parses, and both attempts then die
        // the same way. The wrapped content is real and grounded — unwrap it.
        const unwrapped = unwrapSchemaEchoReply(parsedRaw);
        if (unwrapped) {
          parsedRaw = unwrapped;
        }
      }
      const candidate: Record<string, unknown> = parsedRaw ?? {};
      if (
        isUsableStoreAiReply(candidate.reply) &&
        !looksLikeAiContextEcho(String(candidate.reply)) &&
        !looksLikeRawJsonFragment(String(candidate.reply))
      ) {
        accepted = candidate;
      }
    }
    const raw: Record<string, unknown> = accepted ?? {};
    aiParsed.reply = accepted ? String(raw.reply).trim() : STORE_AI_EMPTY_REPLY_FALLBACK;
    aiParsed.escalated = Boolean(raw.escalated) && (aiConfig?.auto_escalate_on_uncertainty ?? true);
    aiParsed.escalationReason = typeof raw.escalationReason === 'string' ? raw.escalationReason : undefined;
    aiParsed.citedProductIds = Array.isArray(raw.citedProductIds)
      ? raw.citedProductIds.filter((id): id is string => typeof id === 'string' && validProductIds.has(id))
      : [];
    if (
      capabilities.prepareCartActions &&
      typeof raw.suggestedActionProductId === 'string' &&
      validProductIds.has(raw.suggestedActionProductId)
    ) {
      aiParsed.suggestedActions.push({
        type: 'prepare_add_to_cart',
        label: String(raw.suggestedActionLabel || 'View & Add to Cart'),
        payload: { productId: raw.suggestedActionProductId },
        requiresConfirmation: true,
      });
    }
  } catch {
    // requirement 2026-12-07: an AI outage must not permanently stop the
    // conversation. Reply honestly, notify the seller, and stay in AI mode —
    // the next customer message self-heals once the provider recovers. Only
    // the seller's Take Over flips the mode.
    // maintainer fix 2026-12-11: BOTH error classes now get the same honest copy.
    // A seller notification IS inserted below for both, so "the store owner
    // has been notified" is true — the old non-availability variant claimed a
    // "forwarding" handoff instead, which no takeover performs here.
    aiParsed.reply = STORE_AI_ERROR_REPLY;
    aiParsed.escalated = false;
    aiParsed.escalationReason = undefined;
    try {
      await admin.from('notifications').insert({
        user_id: store.owner_id,
        store_id: store.id,
        type: 'ai_unavailable',
        title: `Store AI could not answer in ${store.name}`,
        body: body.content.slice(0, 140),
        link: `/seller?tab=chats&storeId=${store.id}&conversationId=${conv.id}`,
        metadata: { conversationId: conv.id },
      });
      await admin
        .from('chat_conversations')
        .update({
          unread_by_seller: Number(conv.unread_by_seller ?? 0) + 1,
          last_message_at: nowIso,
        })
        .eq('id', conv.id);
    } catch {
      // Best-effort seller signal; the customer reply above still goes out.
    }
  }

  const wasEscalated = conv.mode === 'escalated';
  const prevEscalatedReason =
    typeof conv.escalated_reason === 'string' && conv.escalated_reason ? conv.escalated_reason : null;
  const nextMode = aiParsed.escalated || wasEscalated ? 'escalated' : 'ai';
  const nextEscalatedReason =
    nextMode === 'escalated'
      ? aiParsed.escalated
        ? aiParsed.escalationReason ?? prevEscalatedReason ?? 'AI escalated to seller'
        : prevEscalatedReason ?? 'AI escalated to seller'
      : null;

  const insertAssistantMsg = () =>
    admin
      .from('chat_messages')
      .insert({
        conversation_id: conv.id,
        sender_role: 'store_ai',
        content: aiParsed.reply,
        metadata: {
          escalated: aiParsed.escalated,
          citedProductIds: aiParsed.citedProductIds,
          suggestedActions: aiParsed.suggestedActions,
        },
      })
      .select('*')
      .single();

  let { data: assistantMsg } = await insertAssistantMsg();
  if (!assistantMsg) {
    // Transient Supabase anomaly: the insert returned no row, so the reply was
    // never persisted (history hole + every client surface shows silence).
    // One immediate retry keeps the reply in history; if even the retry fails,
    // aiResult.reply below still carries the full text for client fallbacks.
    ({ data: assistantMsg } = await insertAssistantMsg());
  }

  const { data: updatedConv } = await admin
    .from('chat_conversations')
    .update({
      mode: nextMode,
      escalated_reason: nextEscalatedReason,
      unread_by_seller: Number(conv.unread_by_seller ?? 0) + (nextMode === 'escalated' ? 1 : 0),
      last_message_at: new Date().toISOString(),
    })
    .eq('id', conv.id)
    .select('*, stores(id, name, slug)')
    .single();

  if (aiParsed.escalated) {
    await admin.from('notifications').insert({
      user_id: store.owner_id,
      store_id: store.id,
      type: 'ai_escalation',
      title: `Store AI escalated a chat in ${store.name}`,
      body: aiParsed.escalationReason || body.content.slice(0, 140),
      link: `/seller?tab=chats&storeId=${store.id}&conversationId=${conv.id}`,
      metadata: { conversationId: conv.id },
    });
  } else if (wasEscalated) {
    await admin.from('notifications').insert({
      user_id: store.owner_id,
      store_id: store.id,
      type: 'customer_chat_message',
      title: `New message in ${store.name}`,
      body: body.content.slice(0, 140),
      link: `/seller?tab=chats&storeId=${store.id}&conversationId=${conv.id}`,
      metadata: { conversationId: conv.id },
    });
  }

  return jsonOk(c, {
    userMessage: mapChatMessageRow(customerMsg),
    assistantMessage: assistantMsg ? mapChatMessageRow(assistantMsg) : null,
    conversation: mapChatConversationRow(updatedConv ?? conv),
    aiResult: StoreAIResponseSchema.parse({
      reply: aiParsed.reply,
      escalated: aiParsed.escalated,
      escalationReason: aiParsed.escalationReason,
      suggestedActions: aiParsed.suggestedActions,
      citedProductIds: aiParsed.citedProductIds,
    }),
  });
});
