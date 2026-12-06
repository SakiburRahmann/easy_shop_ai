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
 * - store-chat: Store AI chat.
 * - leads: public lead capture — spam target.
 * - analytics-track: high-frequency beacon; generous cap.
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
