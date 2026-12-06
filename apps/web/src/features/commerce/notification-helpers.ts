import type { NotificationDTO } from './normalize';

export function countUnreadNotifications(items: NotificationDTO[]): number {
  let count = 0;
  for (const item of items) {
    if (!item.isRead) count += 1;
  }
  return count;
}

export function formatUnreadBadge(count: number): string {
  if (count <= 0) return '';
  return count > 9 ? '9+' : String(count);
}

export function mergeNotification(
  existing: NotificationDTO[],
  incoming: NotificationDTO,
  maxItems = 50,
): NotificationDTO[] {
  const index = existing.findIndex((item) => item.id === incoming.id);
  if (index >= 0) {
    const next = [...existing];
    next[index] = incoming;
    return next;
  }
  return [incoming, ...existing].slice(0, maxItems);
}
