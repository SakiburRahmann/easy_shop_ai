import { createRateLimiter, type RateLimiter } from '../lib/rate-limit.js';

/**
 * Shared per-process limiter instances. Routes import these so every mount
 * of a path enforces the SAME counters (module singleton per isolate).
 *
 * Each bucket consults its Cloudflare Rate Limiting binding as an ADDITIONAL
 * edge-wide gate (limits hold across isolates where the binding works), and
 * the in-memory sliding window ALWAYS runs on top of it — see rate-limit.ts
 * for the production evidence (Cloudflare developer-platform#123: the
 * binding's simple mode can over-allow from some colos, so it must never
 * bypass the per-isolate brake).
 *
 * Buckets (binding declared in apps/api/wrangler.toml):
 * - auth-signup: GoTrue admin API writes; brute-force / enumeration brake.
 * - ai: paid AI generation calls (Platform AI + Seller AI).
 * - store-chat: Store AI chat messages (POST).
 * - chat-view: GET /stores/:id/chat — it CREATES the conversation row +
 *   welcome message for every new guest token (SEC-19, 2026-12-22), so an
 *   un-limited GET was an unauthenticated row-flood. 60/min/IP fits the
 *   mobile guest poll cadence (5s = 12/min/chat) for ~5 concurrent guest
 *   chats on one IP while bounding the flood.
 * - leads: public lead capture — spam target.
 * - analytics-track: high-frequency beacon; generous cap.
 * - discount-validate: public promo-code probing brake.
 * - cart-write: POST/PATCH/DELETE /cart/items* are anonymous-writable with a
 *   valid guest token; without a brake a rotating-token POST flood creates a
 *   cart + cart_items row per call (SEC-20, 2026-12-22). 60/min/IP keeps
 *   even rapid add-to-cart bursts comfortable.
 * - engagement-write: authenticated engagement writes (reviews/votes/QnA/
 *   wishlist/follow) — content + notification spam brake (SEC-21).
 * - checkout: authenticated order creation — order/stock flood brake (SEC-22).
 * - order-lookup: public order tracking lookup (order number + billing
 *   email pair) — PII-adjacent read, probe brake.
 */
export const authSignupLimiter: RateLimiter = createRateLimiter({
  bucket: 'auth-signup',
  max: 8,
  windowMs: 60_000,
  bindingEnvKey: 'RATE_LIMITER_SIGNUP',
  doEnvKey: 'RATE_LIMIT_DO',
});

export const aiLimiter: RateLimiter = createRateLimiter({
  bucket: 'ai',
  max: 20,
  windowMs: 60_000,
  bindingEnvKey: 'RATE_LIMITER_AI',
  doEnvKey: 'RATE_LIMIT_DO',
});

export const storeChatLimiter: RateLimiter = createRateLimiter({
  bucket: 'store-chat',
  max: 30,
  windowMs: 60_000,
  bindingEnvKey: 'RATE_LIMITER_CHAT',
  doEnvKey: 'RATE_LIMIT_DO',
});

export const leadsLimiter: RateLimiter = createRateLimiter({
  bucket: 'leads',
  max: 10,
  windowMs: 60_000,
  bindingEnvKey: 'RATE_LIMITER_LEADS',
  doEnvKey: 'RATE_LIMIT_DO',
});

export const analyticsTrackLimiter: RateLimiter = createRateLimiter({
  bucket: 'analytics-track',
  max: 120,
  windowMs: 60_000,
  bindingEnvKey: 'RATE_LIMITER_ANALYTICS',
  doEnvKey: 'RATE_LIMIT_DO',
});

/**
 * GET /stores/:storeId/chat — conversation view + implicit creation brake
 * (SEC-19, 2026-12-22). The GET has a WRITE side effect: getOrCreateConversation
 * inserts a chat_conversations row AND a welcome chat_messages row for every
 * guest token it has not seen, and any visitor can mint valid tokens
 * (guest_<uuid>, chat-identity.ts). Without a limiter that is an unbounded
 * unauthenticated write. 60/min per IP is 10x the heaviest legitimate cadence
 * (mobile guest poll 12/min/chat, chat-polling.ts GUEST_POLL_MS=5000) while
 * making token-rotation floods impractically slow. Identity middleware runs
 * FIRST (mirroring the POST route order), so garbage without a valid identity
 * 401s and never consumes IP budget.
 */
export const chatViewLimiter: RateLimiter = createRateLimiter({
  bucket: 'chat-view',
  max: 60,
  windowMs: 60_000,
  bindingEnvKey: 'RATE_LIMITER_CHAT_VIEW',
  doEnvKey: 'RATE_LIMIT_DO',
});

/**
 * Cart item writes — anonymous-writable with a valid guest token
 * (SEC-20, 2026-12-22). POST /cart/items creates a cart + cart_items row per
 * fresh token and runs ~5 queries per call; PATCH/DELETE mutate existing rows.
 * Every other public write surface (leads, chat, discount validation,
 * analytics) already carried a brake — these three routes were the gap.
 * 60/min/IP stays far above real shopper behavior (rapid add-to-cart tapping
 * included).
 */
export const cartWriteLimiter: RateLimiter = createRateLimiter({
  bucket: 'cart-write',
  max: 60,
  windowMs: 60_000,
  bindingEnvKey: 'RATE_LIMITER_CART',
  doEnvKey: 'RATE_LIMIT_DO',
});

/**
 * Public promo-code validation — brute-force / enumeration brake.
 *
 * POST /discounts/validate lets any visitor probe codes per store. 20/min per
 * IP keeps a real shopper (a handful of code tries at checkout) comfortable
 * while making bulk code dictionary attacks impractically slow.
 *
 * bindingEnvKey added 2026-12-06: this bucket was created after the binding
 * rollout (#69/#92/#94/#96) and initially ran in-memory + DO only. The
 * edge-wide binding closes the cross-colo gap for this bucket too; the
 * limiters-sync test now asserts every bucket declares one.
 */
export const discountValidateLimiter: RateLimiter = createRateLimiter({
  bucket: 'discount-validate',
  max: 20,
  windowMs: 60_000,
  bindingEnvKey: 'RATE_LIMITER_DISCOUNT',
  doEnvKey: 'RATE_LIMIT_DO',
});

/**
 * Authenticated engagement writes — SEC-21 (2026-12-22, maintainer).
 *
 * engagement.ts has NINE requireAuth write endpoints (product/store reviews,
 * review votes POST+DELETE, product QnA, wishlist POST+DELETE, follow
 * POST+DELETE) and none of them carried a brake — the SEC sweep (SEC-10..20)
 * closed every PUBLIC write surface, leaving the authenticated class open.
 * The sharp edges: QnA POST is a pure INSERT *and* inserts a seller
 * notification per question (seller notification-spam vector); reviews render
 * publicly on the PDP (content spam). Sizing MEASURED against real client
 * cadence, not guessed: no client polls any engagement write (web wishlist
 * hydration is GET-only and capped at 24/batch), a browsing user casts a
 * handful of helpfulness votes per minute, and reviews/QnA/follows are
 * 1-2 per session — so 30/min/IP is ~10x the heaviest legitimate cadence
 * while still breaking industrial spam by orders of magnitude (and capping
 * sock-puppet farms to 30 writes/min/IP TOTAL, regardless of account count —
 * signup itself is already capped at 8/min/IP by auth-signup).
 */
export const engagementWriteLimiter: RateLimiter = createRateLimiter({
  bucket: 'engagement-write',
  max: 30,
  windowMs: 60_000,
  bindingEnvKey: 'RATE_LIMITER_ENGAGEMENT',
  doEnvKey: 'RATE_LIMIT_DO',
});

/**
 * Checkout — SEC-22 (2026-12-22, maintainer).
 *
 * POST /checkout is requireAuth but creates a REAL confirmed order per call
 * with a distinct idempotency key: stock reservation inside
 * create_store_order_atomic, a seller notification, dashboard rows. Unbraked,
 * one compromised account floods confirmed orders + stock exhaustion +
 * notification spam at line speed. Sizing measured: a real shopper completes
 * at most 1-2 checkout calls per minute even with double-click retries (the
 * idempotency-key replay path makes retries cheap and safe), and no client
 * polls the endpoint — 6/min/IP is 3x the heaviest legitimate cadence.
 * Identity-before-limiter (requireAuth first) keeps 401s out of the budget.
 */
export const checkoutLimiter: RateLimiter = createRateLimiter({
  bucket: 'checkout',
  max: 6,
  windowMs: 60_000,
  bindingEnvKey: 'RATE_LIMITER_CHECKOUT',
  doEnvKey: 'RATE_LIMIT_DO',
});

/**
 * Public order tracking lookup — 2026-12-23 (maintainer).
 *
 * POST /stores/:slug/orders/lookup matches an (order number, billing email)
 * pair and returns a minimal status view. Both values are lookup credentials:
 * neither alone yields data (constant 404 for any miss), but the endpoint is
 * unauthenticated and PII-adjacent, so a slow probe over guessed pairs gets a
 * real brake. Sizing: a shopper checks one order a couple of times per minute
 * at most (the page is reached from the footer or the confirmation screen);
 * 10/min/IP is 5x the heaviest legitimate cadence while capping pair-guessing
 * at 10 tries/min/IP. No client polls it.
 */
export const orderLookupLimiter: RateLimiter = createRateLimiter({
  bucket: 'order-lookup',
  max: 10,
  windowMs: 60_000,
  bindingEnvKey: 'RATE_LIMITER_ORDER_LOOKUP',
  doEnvKey: 'RATE_LIMIT_DO',
});
