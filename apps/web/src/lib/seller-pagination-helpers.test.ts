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
