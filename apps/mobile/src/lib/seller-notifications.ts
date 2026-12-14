/**
 * Seller notifications feed policy (audit improvement item 1, PR #295 §3).
 *
 * The seller dashboard never surfaced notifications: escalation and chat
 * alerts only existed in the customer AccountScreen, so a seller on mobile
 * was deaf to `human_chat_requested` / `ai_escalation` rows the server
 * already writes for them (chat.ts inserts user_id=store.owner_id).
 *
 * The CartContext pipeline (GET /notifications + realtime INSERT
 * subscription on user_id) is identity-based, so a signed-in seller already
 * receives their rows — this module only adds the seller-work presentation
 * policy: which rows are seller-work alerts vs personal shopper mail, and
 * the actionable-first sort for the dashboard card.
 *
 * Pure functions only.
 */

import type { NotificationItem } from '../context/CartContext';

export type SellerNotificationTone = 'danger' | 'warning' | 'primary' | 'neutral';

/** Seller-work alert types that exist in the API today (chat.ts). */
const SELLER_ACTION_TONES: Record<string, SellerNotificationTone> = {
  human_chat_requested: 'danger', // customer is waiting for a human — act now
  ai_escalation: 'danger', // Store AI gave up — seller must step in
  ai_unavailable: 'warning', // AI down — messages may be going unanswered
  customer_chat_message: 'primary', // new customer message while in human mode
};

/**
 * Seller-alert types the server does NOT write yet (no new_order /
 * return_requested / quote_received inserts anywhere in the API — gap spec
 * filed with maintainer + maintainer for their checkout/returns/quotes routes).
 * Classified here so the dashboard renders them correctly the moment the
 * server-side inserts land — no client change needed then.
 */
const EXPECTED_SELLER_TONES: Record<string, SellerNotificationTone> = {
  new_order: 'primary',
  return_requested: 'warning',
  quote_requested: 'warning',
};

const TONE_WEIGHT: Record<SellerNotificationTone, number> = {
  danger: 0,
  warning: 1,
  primary: 2,
  neutral: 3,
};

export function sellerNotificationTone(type: string): SellerNotificationTone {
  return (
    SELLER_ACTION_TONES[type] ?? EXPECTED_SELLER_TONES[type] ?? 'neutral'
  );
}

/**
 * Split a user's notification rows into the seller-work feed and everything
 * else (a seller account also receives shopper mail — order status updates
 * for their own purchases etc.). The dashboard shows the work feed; the
 * shopper mail stays in AccountScreen where it already renders.
 */
export function splitSellerNotifications(rows: NotificationItem[]): {
  sellerAlerts: NotificationItem[];
  shopperMail: NotificationItem[];
} {
  const sellerAlerts: NotificationItem[] = [];
  const shopperMail: NotificationItem[] = [];
  for (const n of rows) {
    if (n.type in SELLER_ACTION_TONES || n.type in EXPECTED_SELLER_TONES) {
      sellerAlerts.push(n);
    } else {
      shopperMail.push(n);
    }
  }
  return { sellerAlerts, shopperMail };
}

/**
 * Actionable-first, then newest. Unread rows outrank read ones inside the
 * same tone class — the badge count and the list agree on what needs eyes.
 */
export function sortForSellerFeed(rows: NotificationItem[]): NotificationItem[] {
  return [...rows].sort((a, b) => {
    const toneDiff =
      TONE_WEIGHT[sellerNotificationTone(a.type)] -
      TONE_WEIGHT[sellerNotificationTone(b.type)];
    if (toneDiff !== 0) return toneDiff;
    if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

/** Compact relative age for list rows; fixed clock injectable for tests. */
export function formatNotificationAge(iso: string, now: Date = new Date()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const diffMs = Math.max(0, now.getTime() - t);
  const min = Math.floor(diffMs / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  const dt = new Date(t);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${dt.getDate()} ${months[dt.getUTCMonth()]}`;
}
