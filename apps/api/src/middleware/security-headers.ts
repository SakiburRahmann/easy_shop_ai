import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../lib/types.js';

/**
 * Baseline security headers on every API response. Set BEFORE `next()` so
 * Hono merges them into both handler responses and error responses
 * (post-`next()` code is skipped when a handler throws).
 */
export const securityHeaders: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  // The API returns JSON only; framing it has no legitimate use.
  c.header('X-Frame-Options', 'DENY');
  c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  c.header('Cross-Origin-Resource-Policy', 'cross-origin');
  await next();
};
