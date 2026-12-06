import { parseMobileNotificationRoute, type MobileNotificationRoute } from './mobile-ux-helpers';

/** Minimal structural type of the ref we need — avoids importing React Navigation here. */
export interface NavigateLikeRef {
  navigate(name: string, params?: Record<string, unknown>): void;
  navigateTab(name: string): void;
}

/**
 * Drive the navigation ref to the parsed route's tab, then its inner screen.
 * Falls back silently when the app has not finished mounting.
 */
export function navigateNotificationRoute(
  ref: NavigateLikeRef | null,
  route: MobileNotificationRoute | null
): boolean {
  if (!ref || !route) return false;
  ref.navigateTab(route.tab);
  const params = 'params' in route ? (route.params as Record<string, unknown>) : {};
  ref.navigate(route.screen, params);
  return true;
}

/** Shape of the notification payloads our API is expected to send. */
export interface NotificationDataPayload {
  link?: string;
  [key: string]: unknown;
}

/**
 * Extract the deep-link from a tap response without trusting anything:
 * the payload is `notification.request.content.data.link` in Expo pushes
 * triggered from our Worker; anything else returns null.
 */
export function extractNotificationLink(response: unknown): string | null {
  if (!response || typeof response !== 'object') return null;
  const notification = (response as { notification?: unknown }).notification;
  if (!notification || typeof notification !== 'object') return null;
  const request = (notification as { request?: unknown }).request;
  if (!request || typeof request !== 'object') return null;
  const content = (request as { content?: unknown }).content;
  if (!content || typeof content !== 'object') return null;
  const data = (content as { data?: unknown }).data;
  if (!data || typeof data !== 'object') return null;
  const link = (data as NotificationDataPayload).link;
  return typeof link === 'string' && link.trim() ? link.trim() : null;
}

/**
 * Map a tap response to a route (pure, testable) — null when the payload
 * carries no safe internal link.
 */
export function routeFromNotificationResponse(response: unknown): MobileNotificationRoute | null {
  return parseMobileNotificationRoute(extractNotificationLink(response));
}
