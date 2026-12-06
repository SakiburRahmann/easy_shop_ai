import type { ChatConversationDTO, ChatMessageDTO, PageBuilderAST, PageSection } from '@easyshop/shared';

export interface SendStoreChatApiData {
  conversation: ChatConversationDTO;
  messages?: ChatMessageDTO[];
  userMessage?: ChatMessageDTO | null;
  assistantMessage?: ChatMessageDTO | null;
  escalated?: boolean;
}

/**
 * Normalizes POST /stores/:storeId/chat/messages responses whether the API
 * returns `{ userMessage, assistantMessage, conversation }` or `{ messages, conversation }`,
 * merging safely without ever returning undefined or duplicate message IDs.
 */
export function mergeStoreChatTurn(
  existing: ChatMessageDTO[],
  response: SendStoreChatApiData
): ChatMessageDTO[] {
  if (Array.isArray(response.messages) && response.messages.length > 0) {
    return response.messages;
  }
  const incoming = [response.userMessage, response.assistantMessage].filter(
    (msg): msg is ChatMessageDTO => Boolean(msg && msg.id)
  );
  if (incoming.length === 0) return existing;

  const seen = new Set(existing.map((m) => m.id));
  const merged = [...existing];
  for (const msg of incoming) {
    if (seen.has(msg.id)) {
      const idx = merged.findIndex((m) => m.id === msg.id);
      if (idx >= 0) merged[idx] = msg;
    } else {
      seen.add(msg.id);
      merged.push(msg);
    }
  }
  return merged;
}

export function resolveStoreAiMeta(payload: {
  store: { name: string };
  ai?: { enabled: boolean; personaName: string } | null;
  aiChat?: { enabled: boolean; personaName: string } | null;
}): { enabled: boolean; personaName: string } {
  const src = payload.aiChat ?? payload.ai;
  return {
    enabled: src ? Boolean(src.enabled) : true,
    personaName: src?.personaName?.trim() || `${payload.store.name} Concierge`,
  };
}

export function getCardHoverClass(
  hoverEffect: PageSection['animation']['hoverEffect'] | undefined,
  reducedMotion: boolean | null,
  animationPreset: PageBuilderAST['theme']['animationPreset']
): string {
  if (reducedMotion || animationPreset === 'none' || hoverEffect === 'none') {
    return '';
  }
  switch (hoverEffect) {
    case 'scale':
      return 'transition-transform duration-300 hover:scale-[1.015]';
    case 'glow':
      return 'transition-all duration-300 hover:shadow-lg hover:ring-1 hover:ring-current/20';
    case 'underline':
      return 'transition-colors duration-200 hover:underline underline-offset-4';
    case 'lift':
    default:
      return 'transition-all duration-200 hover:-translate-y-1 hover:shadow-md';
  }
}

export function buildNewsletterLeadPayload(email: string, activePageSlug: string) {
  return {
    name: 'Newsletter Subscriber',
    email: email.trim().toLowerCase(),
    subject: 'Newsletter Signup',
    message: `Subscribed via storefront newsletter banner on page "${activePageSlug || 'home'}".`,
    sourcePage: activePageSlug || 'home',
  };
}
