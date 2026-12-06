/**
 * Need-based intent helpers for the Platform AI (owner request, 2026-12-06).
 *
 * The assistant used to ground every single message in the catalog — even "hi"
 * produced a product search, a forced navigate-to-search action and a "zero
 * products found" reply. These helpers keep the grounded catalog flow for real
 * shopping intents and let greetings, thanks and meta questions be answered
 * like a normal conversation.
 */

/** Messages that are pure small talk / meta questions (nothing to search). */
const SMALL_TALK_RE = new RegExp(
  [
    '^h+i+\\W*$',
    '^hey+\\W*$',
    '^hello+\\W*$',
    '^yo\\W*$',
    '^sup\\W*$',
    '^ok(ay)?\\W*$',
    '^cool\\W*$',
    '^nice\\W*$',
    '^great\\W*$',
    '^thanks?( you| a lot| so much| bro| mate)?\\W*$',
    '^thx\\W*$',
    '^ty\\W*$',
    '^good (morning|afternoon|evening|night)\\W*$',
    '^how (are|r) (you|u)( doing)?\\W*$',
    '^what can you do\\W*$',
    '^how can you help( me)?\\W*$',
    '^who are you\\W*$',
    '^help\\W*$',
    '^test\\W*$',
  ].join('|'),
  'i',
);

/** Words that signal the shopper wants catalog results, stores or purchase actions. */
const PRODUCT_INTENT_RE =
  /(buy|find|show|search|look(ing)? ?(for|at)|recommend|suggest|compare|price|prices|cost|cheap|cheaper|under|budget|best|top|order|cart|checkout|store|seller|shop|product|item|stock|availability|available|deliver|delivery|ship|shipping|discount|coupon|code|deal|deals|sale|gift|photo|picture|image|size|color|colour|brand|need|want|get me|help me (pick|choose|decide))/i;

export function isSmallTalk(message: string): boolean {
  return SMALL_TALK_RE.test(message.trim());
}

export function hasProductIntent(message: string): boolean {
  return PRODUCT_INTENT_RE.test(message);
}

/** A friendly conversational answer for small talk, or null when the turn needs the catalog flow. */
export function conversationalReplyFor(message: string): string | null {
  const m = message.trim();
  if (!isSmallTalk(m)) return null;
  const lower = m.toLowerCase();
  if (/thank/.test(lower)) {
    return "You're welcome! Whenever you want me to find a product, compare options, or take you to the right store, just say the word.";
  }
  if (/what can you do|how can you help|who are you|^help$/.test(lower)) {
    return 'I can find products, match a photo to catalog items, compare options, point you to the right store, add items to your cart, and open your cart for checkout. Tell me what you are shopping for, or ask me anything!';
  }
  return "Hi! I'm the EasyShop AI assistant. Tell me what you're shopping for and I'll find it — or ask me anything about the marketplace.";
}

/**
 * Pure conversational replies (`actionType === "show_message"`) must not leak
 * unrelated product or store cards unless the shopper uploaded a photo.
 */
export function shouldAttachCatalogMatches(actionType: string, hasImage: boolean): boolean {
  if (hasImage) return true;
  return actionType !== 'show_message';
}
