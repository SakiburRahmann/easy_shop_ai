import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient } from './supabase';

/**
 * Seller-side realtime wiring for the mobile seller dashboard (audit D3, PR #295).
 *
 * Why this exists: the seller app learned about new customer messages,
 * escalations and takeovers ONLY via manual reloads — no subscription, no
 * unread badges. The customer-side StoreChatModal already subscribes; the
 * tables are in the `supabase_realtime` publication (0001_initial_schema.sql)
 * and RLS grants the store owner SELECT over their store's conversations and
 * messages (`chat_conv_participant` / `chat_msgs_participant` policies), so a
 * direct subscription with the seller's own session is authorized.
 *
 * Pure filter/name builders are exported for unit tests; the two subscribe
 * functions do the channel plumbing with a status callback so degraded
 * realtime degrades LOUDLY (audit D4: silent failures are not acceptable).
 */

export function sellerChatsChannelName(storeId: string): string {
  return `seller-chats-${storeId}`;
}

export function sellerTranscriptChannelName(conversationId: string): string {
  return `seller-conv-${conversationId}`;
}

/** postgres_changes filter: every conversation row of this store. */
export function buildSellerChatsFilter(storeId: string): string {
  return `store_id=eq.${storeId}`;
}

/** postgres_changes filter: every message of one conversation. */
export function buildSellerTranscriptFilter(conversationId: string): string {
  return `conversation_id=eq.${conversationId}`;
}

export interface SellerChatsRealtimeHandlers {
  /** Any conversation row in the store was inserted or updated. */
  onConversationsChanged: () => void;
  /** Realtime status changed (SUBSCRIBED / CHANNEL_ERROR / TIMED_OUT / CLOSED). */
  onStatus?: (status: string) => void;
}

/**
 * Subscribe to conversation changes for one store. Returns a disposer (safe
 * to call more than once).
 */
export function subscribeSellerChats(
  storeId: string,
  handlers: SellerChatsRealtimeHandlers
): () => void {
  const supabase = getSupabaseClient();
  const channel: RealtimeChannel = supabase
    .channel(sellerChatsChannelName(storeId))
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'chat_conversations',
        filter: buildSellerChatsFilter(storeId),
      },
      () => handlers.onConversationsChanged()
    )
    .subscribe((status) => handlers.onStatus?.(status));

  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    void supabase.removeChannel(channel);
  };
}

export interface SellerTranscriptRealtimeHandlers {
  /** A new message landed in the open conversation. */
  onMessage: () => void;
  onStatus?: (status: string) => void;
}

/**
 * Subscribe to new messages of ONE conversation (the open transcript).
 * The chats-list channel stays separate so switching conversations never
 * resubscribes the list.
 */
export function subscribeSellerTranscript(
  conversationId: string,
  handlers: SellerTranscriptRealtimeHandlers
): () => void {
  const supabase = getSupabaseClient();
  const channel: RealtimeChannel = supabase
    .channel(sellerTranscriptChannelName(conversationId))
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'chat_messages',
        filter: buildSellerTranscriptFilter(conversationId),
      },
      () => handlers.onMessage()
    )
    .subscribe((status) => handlers.onStatus?.(status));

  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    void supabase.removeChannel(channel);
  };
}
