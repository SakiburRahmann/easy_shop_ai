import test from 'node:test';
import assert from 'node:assert/strict';
import type { OrderDTO } from '@easyshop/shared';
import {
  buildPackingSlipModel,
  escapeHtml,
  formatPackingSlipAddress,
  renderPackingSlipHtml,
} from './packing-slip';

function orderFixture(overrides: Partial<OrderDTO> = {}): OrderDTO {
  return {
    id: 'ord_1001',
    orderNumber: 'EZ-1001',
    customerId: 'cus_1',
    storeId: 'store_1',
    status: 'processing',
    paymentMethod: 'cod',
    paymentStatus: 'paid',
    subtotalCents: 5000,
    discountCents: 0,
    shippingCents: 500,
    taxCents: 0,
    totalCents: 5500,
    discountCode: null,
    shippingAddress: null,
    trackingNumber: null,
    notes: null,
    items: [],
    createdAt: '2026-12-17T10:30:00.000Z',
    updatedAt: '2026-12-17T10:30:00.000Z',
    ...overrides,
  };
}

test('formatPackingSlipAddress formats the full address the way a courier sheet reads', () => {
  const formatted = formatPackingSlipAddress({
    recipientName: '  Ayesha Rahman ',
    line1: ' 12 Gulshan Ave ',
    line2: ' Apt 4B ',
    city: 'Dhaka',
    state: 'Dhaka Division',
    postalCode: '1212',
    country: 'Bangladesh',
    phone: ' +8801711000000 ',
  });
  assert.deepEqual(formatted, {
    lines: ['Ayesha Rahman', '12 Gulshan Ave', 'Apt 4B', 'Dhaka, Dhaka Division 1212', 'Bangladesh'],
    phone: '+8801711000000',
  });
});

test('formatPackingSlipAddress degrades gracefully on partial addresses', () => {
  // No state -> "City ZIP" on one line.
  assert.deepEqual(formatPackingSlipAddress({ city: 'Dhaka', postalCode: '1212' })?.lines, ['Dhaka 1212']);
  // No city -> state and ZIP do not invent a locality.
  assert.deepEqual(formatPackingSlipAddress({ state: 'Chattogram', postalCode: '4000' })?.lines, [
    'Chattogram 4000',
  ]);
  // Recipient only -> still a usable one-line block.
  assert.deepEqual(formatPackingSlipAddress({ recipientName: 'Rahim' })?.lines, ['Rahim']);
  // Whitespace-only fields are not content.
  assert.equal(formatPackingSlipAddress({ line1: '   ', city: '  ' }), null);
  assert.equal(formatPackingSlipAddress({}), null);
  assert.equal(formatPackingSlipAddress(null), null);
  // Malformed payloads (strings instead of objects) are not addresses.
  assert.equal(formatPackingSlipAddress('12 Gulshan Ave' as unknown as Record<string, unknown>), null);
});

test('formatPackingSlipAddress omits the phone line when absent', () => {
  const formatted = formatPackingSlipAddress({ recipientName: 'Rahim', city: 'Dhaka' });
  assert.equal(formatted?.phone, null);
  assert.deepEqual(formatted?.lines, ['Rahim', 'Dhaka']);
});

test('buildPackingSlipModel keeps only physical items and counts their units', () => {
  const order = orderFixture({
    items: [
      {
        id: 'i1',
        productId: 'p1',
        variantId: null,
        title: 'Cotton Tee',
        variantTitle: 'Black / M',
        fulfillmentType: 'physical',
        quantity: 2,
        unitPriceCents: 1500,
        lineTotalCents: 3000,
        digitalDownloadUrl: null,
        serviceSlot: null,
      },
      {
        id: 'i2',
        productId: 'p2',
        variantId: null,
        title: 'Yoga Class',
        variantTitle: null,
        fulfillmentType: 'service',
        quantity: 1,
        unitPriceCents: 2000,
        lineTotalCents: 2000,
        digitalDownloadUrl: null,
        serviceSlot: { date: '2026-12-20' },
      },
      {
        id: 'i3',
        productId: 'p3',
        variantId: null,
        title: 'E-book',
        variantTitle: null,
        fulfillmentType: 'digital',
        quantity: 3,
        unitPriceCents: 500,
        lineTotalCents: 1500,
        digitalDownloadUrl: 'https://example.com/file.pdf',
        serviceSlot: null,
      },
    ],
  });
  const model = buildPackingSlipModel(order, ' Northwind Goods ');
  assert.equal(model.storeName, 'Northwind Goods');
  assert.equal(model.orderNumber, 'EZ-1001');
  assert.equal(model.statusLabel, 'Processing');
  assert.deepEqual(
    model.items,
    [{ title: 'Cotton Tee', variantTitle: 'Black / M', quantity: 2 }]
  );
  assert.equal(model.totalUnits, 2);
  assert.equal(model.shipTo, null);
  assert.equal(model.phone, null);
  assert.equal(model.note, null);
});

test('buildPackingSlipModel carries the note and trims blank ones away', () => {
  assert.equal(buildPackingSlipModel(orderFixture({ notes: ' Leave at the door ' }), 'Store').note, 'Leave at the door');
  assert.equal(buildPackingSlipModel(orderFixture({ notes: '   ' }), 'Store').note, null);
});

test('buildPackingSlipModel falls back to the order id when the number is missing', () => {
  const order = orderFixture({ orderNumber: '  ', id: 'abc123' });
  assert.equal(buildPackingSlipModel(order, 'Store').orderNumber, 'abc123');
});

test('escapeHtml neutralizes markup characters', () => {
  assert.equal(escapeHtml('a & b'), 'a &amp; b');
  assert.equal(escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(escapeHtml('"quoted" \'single\''), '&quot;quoted&quot; &#39;single&#39;');
});

test('renderPackingSlipHtml escapes buyer-controlled fields', () => {
  const order = orderFixture({
    orderNumber: 'EZ-<script>',
    shippingAddress: {
      recipientName: '<img src=x onerror=alert(1)>',
      line1: '12 Gulshan Ave',
      city: 'Dhaka',
      phone: '<b>',
    },
    notes: '</div><script>steal()</script>',
    items: [
      {
        id: 'i1',
        productId: 'p1',
        variantId: null,
        title: 'Tee </td></tr>',
        variantTitle: 'Red',
        fulfillmentType: 'physical',
        quantity: 1,
        unitPriceCents: 1500,
        lineTotalCents: 1500,
        digitalDownloadUrl: null,
        serviceSlot: null,
      },
    ],
  });
  const html = renderPackingSlipHtml(buildPackingSlipModel(order, 'Store & Sons'));
  // No raw tag can survive from buyer input.
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('<img src=x'), false);
  // The hostile title ships as inert text, not as a table-structure break.
  assert.equal(html.includes('Tee &lt;/td&gt;&lt;/tr&gt;'), true);
  assert.equal(html.includes('&lt;script&gt;'), true);
  assert.equal(html.includes('Store &amp; Sons'), true);
  assert.equal(html.includes('Phone: &lt;b&gt;'), true);
  // The note text itself is harmless as escaped text — the danger is an
  // unescaped tag boundary, so assert those are gone and the escaped form is
  // what ships.
  assert.equal(html.includes('<script>steal()'), false);
  assert.equal(html.includes('&lt;script&gt;steal()'), true);
});

test('renderPackingSlipHtml prints the Shopify-anatomy blocks with real data', () => {
  const order = orderFixture({
    shippingAddress: { recipientName: 'Ayesha Rahman', line1: '12 Gulshan Ave', city: 'Dhaka', country: 'Bangladesh' },
    notes: 'Ring the bell twice',
    items: [
      {
        id: 'i1',
        productId: 'p1',
        variantId: null,
        title: 'Cotton Tee',
        variantTitle: 'Black / M',
        fulfillmentType: 'physical',
        quantity: 3,
        unitPriceCents: 1500,
        lineTotalCents: 4500,
        digitalDownloadUrl: null,
        serviceSlot: null,
      },
    ],
  });
  const html = renderPackingSlipHtml(buildPackingSlipModel(order, 'Northwind Goods'));
  assert.equal(html.includes('Packing slip'), true);
  assert.equal(html.includes('EZ-1001'), true);
  assert.equal(html.includes('Ship to'), true);
  assert.equal(html.includes('Ayesha Rahman'), true);
  assert.equal(html.includes('12 Gulshan Ave'), true);
  assert.equal(html.includes('Cotton Tee'), true);
  assert.equal(html.includes('Black / M'), true);
  assert.equal(html.includes('Ring the bell twice'), true);
  assert.equal(html.includes('<strong>3</strong> units to pack'), true);
  // No SKU column exists: order items carry no SKU, and none is invented.
  assert.equal(html.toLowerCase().includes('sku'), false);
});

test('renderPackingSlipHtml states the honest gaps instead of printing empty blocks', () => {
  const noAddress = renderPackingSlipHtml(buildPackingSlipModel(orderFixture(), 'Store'));
  assert.equal(noAddress.includes('No shipping address on file for this order.'), true);
  assert.equal(noAddress.includes('Phone:'), false);

  const digitalOnly = orderFixture({
    items: [
      {
        id: 'i1',
        productId: 'p1',
        variantId: null,
        title: 'E-book',
        variantTitle: null,
        fulfillmentType: 'digital',
        quantity: 2,
        unitPriceCents: 500,
        lineTotalCents: 1000,
        digitalDownloadUrl: 'https://example.com/file.pdf',
        serviceSlot: null,
      },
    ],
  });
  const digitalHtml = renderPackingSlipHtml(buildPackingSlipModel(digitalOnly, 'Store'));
  assert.equal(digitalHtml.includes('No physical items on this order'), true);
  assert.equal(digitalHtml.includes('0 unit'), false);
});
