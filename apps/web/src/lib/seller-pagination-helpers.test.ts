import assert from 'node:assert/strict';
import test from 'node:test';
import { groupAbandonedCartRows, mergeUniqueById } from './studio-api';

// PRD §5.3-3 (seller dashboard pagination): unit coverage for the pure
// client-side pagination helpers the "Load more" flow relies on.

test('mergeUniqueById preserves order, appends new rows, and drops duplicates', () => {
  const prev = [
    { id: 'a', title: 'A' },
    { id: 'b', title: 'B' },
  ];
  const next = [
    { id: 'b', title: 'B-dup' }, // page-boundary collision
    { id: 'c', title: 'C' },
  ];
  const merged = mergeUniqueById(prev, next);
  assert.deepEqual(
    merged.map((x) => x.id),
    ['a', 'b', 'c']
  );
  assert.equal(merged[1]!.title, 'B', 'existing rows win over duplicates');
});

test('mergeUniqueById returns prev untouched for an empty page', () => {
  const prev = [{ id: 'a' }, { id: 'b' }];
  const merged = mergeUniqueById(prev, []);
  assert.equal(merged, prev);
});

test('groupAbandonedCartRows merges one cart split across pagination pages', () => {
  const row = (cartId: string, qty: number, createdAt: string) => ({
    id: `${cartId}-${qty}`,
    cart_id: cartId,
    quantity: qty,
    created_at: createdAt,
    products: { id: 'p1', title: 'Widget', price_cents: 1500, images: [] },
    carts: {
      id: cartId,
      user_id: null,
      guest_token: 'guest_1',
      nudge_discount_code: null,
      profiles: { email: 'guest@example.com', full_name: 'Guest Shopper' },
    },
  });
  // Two raw rows of the same cart — exactly what happens when page N ends
  // between two items of one cart and the client accumulates pages.
  const grouped = groupAbandonedCartRows([
    row('cart-1', 2, '2026-12-01T00:00:00.000000+00:00'),
    row('cart-1', 1, '2026-12-01T00:00:01.000000+00:00'),
    row('cart-2', 1, '2026-12-01T00:00:02.000000+00:00'),
  ]);
  assert.equal(grouped.length, 2);
  const [first, second] = grouped;
  assert.equal(first!.id, 'cart-1');
  assert.equal(first!.itemCount, 3);
  assert.equal(first!.subtotalCents, 1500 * 3);
  assert.equal(second!.id, 'cart-2');
  assert.equal(second!.itemCount, 1);
});

test('groupAbandonedCartRows handles guest carts without profile data', () => {
  const grouped = groupAbandonedCartRows([
    {
      id: 'row-1',
      cart_id: 'cart-1',
      quantity: 1,
      created_at: '2026-12-01T00:00:00.000000+00:00',
      products: null,
      carts: null,
    },
  ]);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0]!.customerEmail, null);
  assert.equal(grouped[0]!.customerName, null);
  assert.equal(grouped[0]!.subtotalCents, 0);
});

test('groupAbandonedCartRows marks guest vs account carts honestly', () => {
  const mk = (userId: string | null) => ({
    id: 'row-1',
    cart_id: 'cart-1',
    quantity: 1,
    created_at: '2026-12-01T00:00:00.000000+00:00',
    products: { id: 'p1', title: 'Widget', price_cents: 1500 },
    carts: { id: 'cart-1', user_id: userId, guest_token: 'g', nudge_discount_code: null },
  });
  // No user_id → the nudge endpoint cannot notify anyone → isGuest.
  assert.equal(groupAbandonedCartRows([mk(null)])[0]!.isGuest, true);
  assert.equal(groupAbandonedCartRows([mk('u-1')])[0]!.isGuest, false);
  assert.equal(groupAbandonedCartRows([{ id: 'r', cart_id: 'c', quantity: 1, created_at: '2026-12-01T00:00:00Z' }])[0]!.isGuest, true);
});

test('groupAbandonedCartRows collects item titles per cart and never fabricates nudgedAt', () => {
  const grouped = groupAbandonedCartRows([
    {
      id: 'r1',
      cart_id: 'cart-1',
      quantity: 2,
      created_at: '2026-12-01T00:00:00Z',
      products: { id: 'p1', title: 'Wool Coat', price_cents: 1500 },
      carts: { id: 'cart-1', user_id: 'u-1', nudge_discount_code: 'WELCOME10' },
    },
    {
      id: 'r2',
      cart_id: 'cart-1',
      quantity: 1,
      created_at: '2026-12-01T00:00:05Z',
      products: { id: 'p2', title: 'Canvas Tote', price_cents: 8900 },
      carts: { id: 'cart-1', user_id: 'u-1', nudge_discount_code: 'WELCOME10' },
    },
  ]);
  assert.equal(grouped.length, 1);
  const cart = grouped[0]!;
  assert.deepEqual(cart.items, [
    { title: 'Wool Coat', qty: 2 },
    { title: 'Canvas Tote', qty: 1 },
  ]);
  // The discount code on the cart is NOT evidence a nudge was sent — the
  // fabricated nudgedAt mapping is gone for good.
  assert.equal('nudgedAt' in cart, false);
});
