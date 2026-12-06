import type { MiddlewareHandler } from 'hono';
import { ApiError } from './errors.js';
import type { AppEnv } from './types.js';

/**
 * The web client sends `X-Guest-Token: guest_<uuid>` on every request (same
 * identity as the guest cart). Store chat accepts that as a valid anonymous
 * identity so visitors never need an account to talk to a store's AI
 * (owner request, 2026-12-06).
 */
const GUEST_CHAT_TOKEN_RE = /^guest_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidGuestChatToken(token: string | null | undefined): boolean {
  return typeof token === 'string' && GUEST_CHAT_TOKEN_RE.test(token);
}

/** Store chat identity: a signed-in user OR an anonymous guest with a valid token. */
export const chatIdentity: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get('userId')) return next();
  const guest = c.get('guestToken');
  if (isValidGuestChatToken(guest)) return next();
  throw new ApiError(401, 'CHAT_IDENTITY_REQUIRED', 'Sign in or provide a valid guest token to chat.');
};
