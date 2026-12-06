import type { SellerNotificationDTO, ShippingProfileDTO } from './studio-api';

export function clampShippingProfile(profile: ShippingProfileDTO): ShippingProfileDTO {
  const flatRateCents = Math.max(0, Math.round(Number(profile.flatRateCents) || 0));
  const freeShippingThresholdCents =
    profile.freeShippingThresholdCents == null
      ? null
      : Math.max(0, Math.round(Number(profile.freeShippingThresholdCents) || 0));
  const taxRateBps = Math.max(0, Math.min(5000, Math.round(Number(profile.taxRateBps) || 0)));
  return {
    ...profile,
    name: profile.name.trim() || 'Standard Shipping',
    region: profile.region.trim() || 'Domestic',
    estimatedDays: profile.estimatedDays.trim() || '3–5 business days',
    flatRateCents,
    freeShippingThresholdCents,
    taxRateBps,
  };
}

export function markNotificationReadInList(
  notifications: SellerNotificationDTO[],
  id: string
): SellerNotificationDTO[] {
  return notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n));
}

export function markAllNotificationsReadInList(
  notifications: SellerNotificationDTO[]
): SellerNotificationDTO[] {
  return notifications.map((n) => (n.isRead ? n : { ...n, isRead: true }));
}

export function countUnreadNotifications(notifications: SellerNotificationDTO[]): number {
  return notifications.reduce((acc, n) => acc + (n.isRead ? 0 : 1), 0);
}

export function pickNextChatConversationId(
  currentId: string | null,
  conversationIds: string[]
): string | null {
  if (currentId && conversationIds.includes(currentId)) {
    return currentId;
  }
  return conversationIds[0] ?? null;
}

export function buildSellerAssistantWelcome(storeName: string): string {
  return `Hi! I'm your Seller Assistant AI for ${storeName}. Tell me what you want to change—for example: "Update hero headline for Winter Capsule" or "Create a 15% discount code WINTER15".`;
}
