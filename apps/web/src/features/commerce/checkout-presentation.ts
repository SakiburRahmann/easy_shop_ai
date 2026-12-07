import type { Address } from './checkout-rules';

export function getCheckoutPaymentStepNumber(_needsShipping: boolean, hasService: boolean): number {
  return hasService ? 4 : 3;
}

export function formatConfirmationHeadline(orderCount: number): string {
  return orderCount === 1
    ? 'Thank you. Your order is placed.'
    : 'Thank you. Your orders are placed.';
}

export function formatConfirmationSubtext(orderCount: number): string {
  if (orderCount <= 0) {
    return 'We could not find the orders for this confirmation.';
  }
  return orderCount === 1
    ? 'One order was created for this store. You will be notified here and in your account as it ships or unlocks.'
    : `${orderCount} orders were created, one per store. You will be notified here and in your account when each store updates its status.`;
}

export function sortAddressesDefaultFirst(addresses: readonly Address[]): Address[] {
  return [...addresses].sort((a, b) => Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault)));
}

export function formatUnreadCountLabel(unreadCount: number): string {
  const clean = Math.max(0, Math.trunc(unreadCount));
  if (clean === 0) return 'All caught up';
  return `${clean} unread`;
}
