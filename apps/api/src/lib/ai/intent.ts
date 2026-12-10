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
    '^(h+i+|hey+|hello+|yo|sup)( there| everyone| team)?\\W*$',
    '^ok(ay)?\\W*$',
    '^cool\\W*$',
    '^nice\\W*$',
    '^great\\W*$',
    '^(thanks?(?: you)?|thank you)(?: very much| a lot| so much| bro| mate)?\\W*$',
    '^thx\\W*$',
    '^ty\\W*$',
    '^good (morning|afternoon|evening|night)(?: everyone| there)?\\W*$',
    '^how (are|r) (you|u)(?: doing)?\\W*$',
    '^what can you do\\W*$',
    '^how can you help(?: me)?\\W*$',
    '^who are you\\W*$',
    '^help\\W*$',
    '^test\\W*$',
    '^(what is|how does) easy\\s*shop(?: ai)?(?: work)?\\W*$',
    '^(how (?:do|can) i |i want to )?(open|create|start|launch) (?:a )?(?:my )?(store|shop)(?: here| on easy\\s*shop)?\\W*$',
    '^(how (?:do|can) i |i want to )?(?:become a seller|sell on easy\\s*shop)\\W*$',
  ].join('|'),
  'i',
);

/**
 * Whole-word patterns that signal the shopper wants catalog results, stores or
 * purchase actions. Using word boundaries prevents brand/policy terms like
 * "buyer" or "EasyShop" from triggering product-search fallbacks.
 */
const PRODUCT_INTENT_RE =
  /\b(buy|find|show|search|look(?:ing)?\s+(?:for|at)|recommend|suggest|compare|prices?|cost|cheap(?:er)?|under|budget|best|top|orders?|carts?|checkout|stores?|sellers?|shops?|products?|items?|stock|availability|available|deliver(?:y)?|ship(?:ping)?|discounts?|coupons?|codes?|deals?|sale|gifts?|photos?|pictures?|images?|size|colou?r|brand|need|want|get me|help me (?:pick|choose|decide))\b/i;

export function isSmallTalk(message: string): boolean {
  return SMALL_TALK_RE.test(message.trim());
}

export function hasProductIntent(message: string): boolean {
  const sanitized = message.replace(/\beasy\s*shop(?:\s*ai)?\b/gi, ' ');
  return PRODUCT_INTENT_RE.test(sanitized);
}

/** A friendly conversational answer for small talk, or null when the turn needs the catalog flow. */
export function conversationalReplyFor(message: string): string | null {
  const m = message.trim();
  if (!isSmallTalk(m)) return null;
  const lower = m.toLowerCase();
  if (/thank|\b(thx|ty)\b/.test(lower)) {
    return "You're welcome! Whenever you want me to find a product, compare options, or take you to the right store, just say the word.";
  }
  if (/(open|create|start|launch).*\b(store|shop)\b|become a seller|sell on easy\s*shop/.test(lower)) {
    return 'To open your own storefront on EasyShop, sign in and open the Seller Studio (/seller). You can pick a template, customize your storefront with the Visual Editor or Seller AI, and publish products right away.';
  }
  if (/what is easy\s*shop|how does easy\s*shop.*work/.test(lower)) {
    return 'EasyShop is a multi-store marketplace where independent brands run custom AI-powered storefronts. Tell me what product or store you are looking for and I will take you straight there.';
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

/**
 * Only synthesize a default `navigate_to_search` action when the model did not
 * explicitly pick `show_message` and the message has product/image intent.
 */
export function shouldFallbackToSearch(
  actionType: string,
  hasImage: boolean,
  message: string
): boolean {
  if (hasImage) return true;
  if (actionType === 'show_message') return false;
  return hasProductIntent(message);
}

/**
 * Catch-fallback helper for routing to `/stores` vs `/search`, ignoring the
 * platform brand name "EasyShop".
 */
export function isStoreDirectoryFallbackQuery(message: string): boolean {
  const sanitized = message.replace(/\beasy\s*shop(?:\s*ai)?\b/gi, ' ');
  return /\b(?:stores?|shops?)\b/i.test(sanitized);
}
