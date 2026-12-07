import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatConfirmationHeadline,
  formatConfirmationSubtext,
  formatUnreadCountLabel,
  getCheckoutPaymentStepNumber,
  sortAddressesDefaultFirst,
} from './checkout-presentation';
import type { Address } from './checkout-rules';

test('getCheckoutPaymentStepNumber keeps step numbering monotonic', () => {
  assert.equal(getCheckoutPaymentStepNumber(true, false), 3);
  assert.equal(getCheckoutPaymentStepNumber(true, true), 4);
  assert.equal(getCheckoutPaymentStepNumber(false, false), 3);
  // Regression guard: digital+service carts used to emit two Step 3 headers
  assert.equal(getCheckoutPaymentStepNumber(false, true), 4);
});

test('confirmation copy adjusts cleanly for zero, single, and multi-store orders', () => {
  assert.match(formatConfirmationHeadline(1), /order is placed/);
  assert.match(formatConfirmationHeadline(2), /orders are placed/);
  assert.match(formatConfirmationSubtext(0), /could not find/);
  assert.match(formatConfirmationSubtext(1), /One order was created/);
  assert.match(formatConfirmationSubtext(3), /^3 orders were created/);
});

test('sortAddressesDefaultFirst bubbles default address to index 0 without mutation', () => {
  const base: Address[] = [
    { id: 'a1', label: 'Studio', line1: '10 Main', city: 'NY', state: 'NY', recipientName: 'Alex Buyer', phone: '+14155550101', postalCode: '10001', country: 'US', isDefault: false },
    { id: 'a2', label: 'Home', line1: '20 Oak', city: 'SF', state: 'CA', recipientName: 'Alex Buyer', phone: '+14155550101', postalCode: '94107', country: 'US', isDefault: true },
  ];
  const sorted = sortAddressesDefaultFirst(base);
  assert.equal(sorted[0]?.id, 'a2');
  assert.equal(base[0]?.id, 'a1');
});

test('formatUnreadCountLabel formats zero and positive counts', () => {
  assert.equal(formatUnreadCountLabel(0), 'All caught up');
  assert.equal(formatUnreadCountLabel(-2), 'All caught up');
  assert.equal(formatUnreadCountLabel(4), '4 unread');
});
