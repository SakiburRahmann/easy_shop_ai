import { Type } from '@google/genai';
import { Hono } from 'hono';
import {
  SendChatMessageSchema,
  StoreAIResponseSchema,
} from '@easyshop/shared';
import { AIUnavailableError, createAIProvider } from '../lib/ai/provider.js';
import { buildStoreAiSystemPrompt, detectHumanHandoffRequest } from '../lib/ai/tools.js';
import { parseStructuredAiJson } from '../lib/ai-route-helpers.js';
import { isValidUuid } from '../lib/cart-checkout-policy.js';
import { ApiError, jsonOk, parseJsonBody } from '../lib/errors.js';
import { mapChatConversationRow, mapChatMessageRow } from '../lib/mappers.js';
import { createAdminClient } from '../lib/supabase.js';
import type { AppEnv, AuthUser } from '../lib/types.js';
import { storeChatLimiter } from '../middleware/limiters.js';

export const chatRoutes = new Hono<AppEnv>();

/**
 * A chat participant is either a signed-in user or a guest carrying the
 * X-Guest-Token header that web/mobile clients already send on every request
 * (same mechanism as guest carts). Owner directive 2026-12-06: the public
 * storefront chat must not require sign-up, so neither chat route uses
 * requireAuth — they resolve an identity instead.
 */
interface ChatIdentity {
  user: AuthUser | null;
  guestToken: string | null;
}

export function resolveChatIdentity(c: { get: (key: 'user' | 'guestToken') => AuthUser | string | null }): ChatIdentity {
  const identity: ChatIdentity = { user: c.get('user') as AuthUser | null, guestToken: c.get('guestToken') as string | null };
  if (!identity.user && !identity.guestToken) {
    throw new ApiError(401, 'CHAT_IDENTITY_REQUIRED', 'Sign in or provide X-Guest-Token to chat');
  }
  return identity;
}

async function insertWelcomeMessage(admin: ReturnType<typeof createAdminClient>, conversationId: string) {
  await admin.from('chat_messages').insert({
    conversation_id: conversationId,
    sender_role: 'store_ai',
    content: 'Hi! Welcome to our store. Ask me about products, sizing, stock, discounts, or your orders—or request a human owner anytime.',
  });
}

async function getOrCreateConversation(
  admin: ReturnType<typeof createAdminClient>,
  storeId: string,
  identity: ChatIdentity
) {
  // Signed-in shoppers keep the (store, customer) conversation. A leftover
  // guest conversation for the still-sent guest token is claimed and upgraded
  // so the shopper keeps their history — same idea as guest-cart merge.
  if (identity.user) {
    if (identity.guestToken) {
      const { data: guestConv } = await admin
        .from('chat_conversations')
        .select('*, stores(id, name, slug)')
        .eq('store_id', storeId)
        .eq('guest_token', identity.guestToken)
        .is('customer_id', null)
        .maybeSingle();
      if (guestConv) {
        const { data: adopted, error } = await admin
          .from('chat_conversations')
          .update({ customer_id: identity.user.id, guest_token: null })
          .eq('id', guestConv.id)
          .select('*, stores(id, name, slug)')
          .single();
        if (!error && adopted) return adopted;
        // Adoption race lost to a concurrent request: fall through to lookup.
      }
    }
    const { data: existing } = await admin
      .from('chat_conversations')
      .select('*, stores(id, name, slug)')
      .eq('store_id', storeId)
      .eq('customer_id', identity.user.id)
      .maybeSingle();
    if (existing) return existing;
    const { data: created, error } = await admin
      .from('chat_conversations')
      .insert({ store_id: storeId, customer_id: identity.user.id, mode: 'ai' })
      .select('*, stores(id, name, slug)')
      .single();
    if (error) throw new ApiError(500, 'DB_ERROR', error.message);
    await insertWelcomeMessage(admin, created.id);
    return created;
  }

  // Guests: one conversation per (store, guest token).
  const guestToken = identity.guestToken!;
  const { data: existingGuest } = await admin
    .from('chat_conversations')
    .select('*, stores(id, name, slug)')
    .eq('store_id', storeId)
    .eq('guest_token', guestToken)
    .is('customer_id', null)
    .maybeSingle();
  if (existingGuest) return existingGuest;
  const { data: createdGuest, error: guestError } = await admin
    .from('chat_conversations')
    .insert({ store_id: storeId, guest_token: guestToken, mode: 'ai' })
    .select('*, stores(id, name, slug)')
    .single();
  if (guestError) throw new ApiError(500, 'DB_ERROR', guestError.message);
  await insertWelcomeMessage(admin, createdGuest.id);
  return createdGuest;
}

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

chatRoutes.get('/stores/:storeId/chat', async (c) => {
  const storeId = c.req.param('storeId');
  if (!isValidUuid(storeId)) throw new ApiError(400, 'INVALID_STORE_ID', 'Invalid store ID');
  const identity = resolveChatIdentity(c);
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

chatRoutes.post('/stores/:storeId/chat/messages', storeChatLimiter.middleware, async (c) => {
  const storeId = c.req.param('storeId');
  if (!isValidUuid(storeId)) throw new ApiError(400, 'INVALID_STORE_ID', 'Invalid store ID');
  const identity = resolveChatIdentity(c);
  const userId = identity.user?.id ?? null;
  const body = await parseJsonBody(c, SendChatMessageSchema);
  const admin = createAdminClient(c.env);

  const { data: store } = await admin
    .from('stores')
    .select('id, owner_id, name, slug, description, status')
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
      sender_id: userId,
      sender_role: 'customer',
      content: body.content,
    })
    // sender_id is nullable: guest shoppers chat without an account, so their
    // messages carry no profile reference — the conversation still threads by
    // guest token.
    .select('*')
    .single();
  if (msgErr) throw new ApiError(500, 'DB_ERROR', msgErr.message);

  const wantsHuman = body.requestHuman || detectHumanHandoffRequest(body.content);

  if (wantsHuman) {
    const reason = body.requestHuman
      ? 'Customer clicked Talk to Human Owner'
      : 'Customer asked to speak with a human representative';

    const { data: updatedConv } = await admin
      .from('chat_conversations')
      .update({
        mode: 'human',
        escalated_reason: reason,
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
        content: 'I have notified the store owner and paused AI replies. A human representative will reply here shortly.',
        metadata: { escalated: true, reason },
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
      escalated: true,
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

  // Invoke Store AI with live store catalog, discounts, customer's orders for this store, and config
  const [{ data: aiConfig }, { data: products }, { data: discounts }, { data: orders }, { data: recentMsgs }] =
    await Promise.all([
      admin.from('store_ai_configs').select('*').eq('store_id', storeId).maybeSingle(),
      admin
        .from('products')
        .select('id, slug, title, price_cents, stock_qty, track_inventory, fulfillment_type, wholesale_tiers, description, product_variants(id, title, price_cents, stock_qty)')
        .eq('store_id', storeId)
        .eq('status', 'active')
        .limit(40),
      admin
        .from('discounts')
        .select('code, description, type, value, min_order_cents, expires_at')
        .eq('store_id', storeId)
        .eq('is_active', true),
      // Guests have no order history to ground the AI on; the query is
      // skipped rather than filtered by a null customer_id.
      admin
        .from('orders')
        .select('order_number, status, total_cents, tracking_number, created_at')
        .eq('store_id', storeId)
        .eq('customer_id', userId ?? '00000000-0000-0000-0000-000000000000')
        .order('created_at', { ascending: false })
        .limit(10),
      admin
        .from('chat_messages')
        .select('sender_role, content')
        .eq('conversation_id', conv.id)
        .order('created_at', { ascending: false })
        .limit(10),
    ]);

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

    return jsonOk(c, {
      userMessage: mapChatMessageRow(customerMsg),
      assistantMessage: null,
      conversation: mapChatConversationRow(updatedConv ?? conv),
      escalated: false,
    });
  }

  const systemPrompt = buildStoreAiSystemPrompt({
    storeName: store.name,
    storeDescription: store.description,
    personaName: aiConfig?.persona_name ?? 'Store Concierge',
    tone: aiConfig?.tone ?? 'warm, helpful, concise',
    systemRules: aiConfig?.system_rules ?? '',
    faqs: Array.isArray(aiConfig?.faqs) ? aiConfig.faqs : [],
  });

  const liveContext = [
    systemPrompt,
    `STORE CATALOG:\n${JSON.stringify(products ?? [])}`,
    `ACTIVE DISCOUNTS:\n${JSON.stringify(discounts ?? [])}`,
    `CUSTOMER ORDERS IN THIS STORE:\n${JSON.stringify(orders ?? [])}`,
  ].join('\n\n');

  const history = (recentMsgs ?? [])
    .slice(1)
    .reverse()
    .map((m) => ({
      role: (m.sender_role === 'customer' ? 'user' : 'assistant') as 'user' | 'assistant',
      content: String(m.content),
    }));

  let aiParsed = {
    reply: 'I am forwarding your question to the store owner so they can help you directly.',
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
    const aiRes = await provider.generateStructured({
      systemInstruction: liveContext,
      prompt: body.content,
      history,
      responseSchema: StoreAiStructuredSchema,
    });
    const parsedRaw = parseStructuredAiJson(aiRes.text);
    const raw = (parsedRaw ?? {}) as Record<string, any>;
    if (!parsedRaw && aiRes.text && aiRes.text.trim()) {
      raw.reply = aiRes.text.trim();
    }
    const validProductIds = new Set((products ?? []).map((p) => p.id));
    aiParsed.reply = String(raw.reply || aiParsed.reply);
    aiParsed.escalated = Boolean(raw.escalated) && (aiConfig?.auto_escalate_on_uncertainty ?? true);
    aiParsed.escalationReason = typeof raw.escalationReason === 'string' ? raw.escalationReason : undefined;
    aiParsed.citedProductIds = Array.isArray(raw.citedProductIds)
      ? raw.citedProductIds.filter((id): id is string => typeof id === 'string' && validProductIds.has(id))
      : [];
    if (typeof raw.suggestedActionProductId === 'string' && validProductIds.has(raw.suggestedActionProductId)) {
      aiParsed.suggestedActions.push({
        type: 'prepare_add_to_cart',
        label: String(raw.suggestedActionLabel || 'View & Add to Cart'),
        payload: { productId: raw.suggestedActionProductId },
        requiresConfirmation: true,
      });
    }
  } catch (err) {
    aiParsed.escalated = true;
    aiParsed.escalationReason =
      err instanceof AIUnavailableError ? 'Store AI temporarily unavailable' : 'Store AI escalation fallback';
  }

  const nextMode = aiParsed.escalated ? 'escalated' : 'ai';

  const { data: assistantMsg } = await admin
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

  const { data: updatedConv } = await admin
    .from('chat_conversations')
    .update({
      mode: nextMode,
      escalated_reason: aiParsed.escalated ? aiParsed.escalationReason ?? 'AI escalated to seller' : null,
      unread_by_seller: Number(conv.unread_by_seller ?? 0) + (aiParsed.escalated ? 1 : 0),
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
