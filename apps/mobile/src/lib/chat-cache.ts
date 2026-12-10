import type { ChatMessageDTO } from '@easyshop/shared';

/**
 * Identity-scoped store-chat cache keys (audit D1, PR #295).
 *
 * The server keys a conversation by customer_id for signed-in users or by the
 * device's stable guest token for guests (apps/api chat.ts getOrCreateConversation).
 * The cache must therefore be scoped per identity — a per-store key lets one
 * identity's conversation history render inside another identity's chat view
 * (e.g. a guest's messages visible to the signed-in user on the same device),
 * and the stale copy survives because an empty server response never overwrote
 * a non-empty state.
 *
 * Owner directive 2026-12-07 (chat history must survive closing the widget) is
 * preserved: the cache is still per store, just additionally namespaced by the
 * identity that owns the conversation, so persistence holds for each identity.
 */

const CACHE_PREFIX = 'esai_chat_';
const LEGACY_SUFFIX = '';
const USER_SEGMENT = (userId: string) => `u_${userId}`;
const GUEST_SEGMENT = 'g';

/** Max messages kept in the cache — mirrors the previous 100-message cap. */
export const CHAT_CACHE_MESSAGE_LIMIT = 100;

export interface StoreChatIdentity {
  /** Supabase user id when signed in, null for the device guest. */
  userId: string | null;
}

export interface StoreChatCacheRecord {
  /** Conversation the messages belong to (recorded to detect rotation). */
  conversationId: string | null;
  messages: ChatMessageDTO[];
}

/**
 * Cache key for one identity's conversation with one store.
 * Signed-in users get their own namespace; the device guest shares one.
 */
export function buildStoreChatCacheKey(storeId: string, identity: StoreChatIdentity): string {
  const identitySegment =
    identity.userId && identity.userId.length > 0 ? USER_SEGMENT(identity.userId) : GUEST_SEGMENT;
  return `${CACHE_PREFIX}${storeId}_${identitySegment}`;
}

/** Pre-D1 key (per store only). Returned so callers can purge stale records. */
export function legacyStoreChatCacheKey(storeId: string): string {
  return `${CACHE_PREFIX}${storeId}${LEGACY_SUFFIX}`;
}

/** Serialize a cache record for storage. Invalid messages are dropped. */
export function serializeStoreChatCache(
  conversationId: string | null,
  messages: ChatMessageDTO[]
): string {
  return JSON.stringify({
    conversationId: typeof conversationId === 'string' ? conversationId : null,
    messages: pickCacheableMessages(messages),
  });
}

/**
 * Parse a cache record. Returns null for absent/corrupt input. A record whose
 * `messages` field is present but not an array is corrupt and rejected; a
 * valid empty messages array is preserved as an empty record.
 */
export function parseStoreChatCache(raw: string | null): StoreChatCacheRecord | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const record = parsed as { conversationId?: unknown; messages?: unknown };
  // Legacy pre-conversationId records wrote { messages: [...] } — accepted.
  // Anything else without a valid messages array is corrupt and rejected.
  if (record.messages !== undefined && !Array.isArray(record.messages)) return null;
  const messages = Array.isArray(record.messages)
    ? record.messages.filter((m): m is ChatMessageDTO => isCacheableMessage(m))
    : [];
  const conversationId =
    typeof record.conversationId === 'string' && record.conversationId.length > 0
      ? record.conversationId
      : null;
  return { conversationId, messages };
}

/** Clamp to the cap; type-guard each entry. Exported for tests. */
export function pickCacheableMessages(messages: ChatMessageDTO[]): ChatMessageDTO[] {
  const safe = messages.filter((m) => isCacheableMessage(m));
  return safe.slice(-CHAT_CACHE_MESSAGE_LIMIT);
}

function isCacheableMessage(value: unknown): value is ChatMessageDTO {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { id?: unknown }).id === 'string' &&
    typeof (value as { content?: unknown }).content === 'string'
  );
}
