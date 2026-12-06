import { createRateLimiter, type RateLimiter } from '../lib/rate-limit.js';

/**
 * Shared per-process limiter instances. Routes import these so every mount
 * of a path enforces the SAME counters (module singleton per isolate).
 *
 * Buckets:
 * - auth-signup: GoTrue admin API writes; brute-force / enumeration brake.
 * - ai: paid Gemini calls (platform AI + seller AI generation).
 * - store-chat: Gemini-backed store chat.
 * - leads: public lead capture — spam target.
 * - analytics-track: high-frequency beacon; generous cap.
 */
export const authSignupLimiter: RateLimiter = createRateLimiter({
  bucket: 'auth-signup',
  max: 8,
  windowMs: 60_000,
});

export const aiLimiter: RateLimiter = createRateLimiter({
  bucket: 'ai',
  max: 20,
  windowMs: 60_000,
});

export const storeChatLimiter: RateLimiter = createRateLimiter({
  bucket: 'store-chat',
  max: 30,
  windowMs: 60_000,
});

export const leadsLimiter: RateLimiter = createRateLimiter({
  bucket: 'leads',
  max: 10,
  windowMs: 60_000,
});

export const analyticsTrackLimiter: RateLimiter = createRateLimiter({
  bucket: 'analytics-track',
  max: 120,
  windowMs: 60_000,
});

/**
 * Public promo-code validation — brute-force / enumeration brake.
 *
 * POST /discounts/validate lets any visitor probe codes per store. 20/min per
 * IP keeps a real shopper (a handful of code tries at checkout) comfortable
 * while making bulk code dictionary attacks impractically slow.
 */
export const discountValidateLimiter: RateLimiter = createRateLimiter({
  bucket: 'discount-validate',
  max: 20,
  windowMs: 60_000,
});
