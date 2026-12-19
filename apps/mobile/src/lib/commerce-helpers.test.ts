import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMinutesToTime,
  computeCartSignature,
  pickDefaultSavedAddress,
  sanitizeCartQuantity,
  buildCustomServiceSlot,
  buildMobileTemplateAst,
  calculateAppliedDiscountTotal,
  formatServiceSlot,
  getMobileTemplatesForCategory,
  getSellerNextOrderStatuses,
  groupAbandonedCarts,
  isOrderCancellable,
  MOBILE_STORE_TEMPLATES,
  prunePromosForStores,
  isDirectMobileUpsellAddEligible,
  pickMobileCartUpsells,
  selectMobileUpsellSeeds,
  toDiscountCodesPayload,
} from './commerce-helpers.js';

test('discount helpers map codes, compute active discount total, and prune removed stores', () => {
  const applied = {
    'store-1': { code: 'save10', discountCents: 1000 },
    'store-2': { code: 'WELCOME20', discountCents: 5000 },
  };
  assert.deepEqual(toDiscountCodesPayload(applied), {
    'store-1': 'SAVE10',
    'store-2': 'WELCOME20',
  });
  assert.equal(
    calculateAppliedDiscountTotal(applied, [
      { store: { id: 'store-1' }, subtotalCents: 3500 },
      { store: { id: 'store-2' }, subtotalCents: 3000 },
    ]),
    4000
  );
  assert.deepEqual(Object.keys(prunePromosForStores(applied, ['store-1'])), ['store-1']);
});

test('service slot helpers format and validate custom slots consistently', () => {
  assert.equal(
    formatServiceSlot({ date: '2026-12-10', startTime: '10:00', endTime: '11:00' }),
    'Dec 10, 2026 · 10:00 – 11:00'
  );
  assert.equal(
    formatServiceSlot({ dayOfWeek: 1, startTime: '09:00', endTime: '09:30' }),
    'Mondays · 09:00 – 09:30'
  );
  assert.equal(addMinutesToTime('10:30', 90), '12:00');
  assert.equal(buildCustomServiceSlot({ date: 'bad-date', startTime: '10:00' }), null);
  assert.deepEqual(
    buildCustomServiceSlot({ date: '2026-12-20', startTime: '9:30', durationMins: 45 }),
    { date: '2026-12-20', startTime: '09:30', endTime: '10:15', available: true }
  );
});

test('order cancellability and seller status transitions cover confirmed orders', () => {
  assert.equal(isOrderCancellable('pending'), true);
  assert.equal(isOrderCancellable('confirmed'), true);
  assert.equal(isOrderCancellable('processing'), true);
  assert.equal(isOrderCancellable('shipped'), false);

  const confirmedNext = getSellerNextOrderStatuses('confirmed').map((x) => x.status);
  assert.deepEqual(confirmedNext, ['processing', 'shipped', 'cancelled']);
  assert.deepEqual(
    getSellerNextOrderStatuses('shipped').map((x) => x.status),
    ['delivered']
  );
});

test('groupAbandonedCarts groups rows by cart_id so nudge receives cartId instead of line item id', () => {
  const grouped = groupAbandonedCarts([
    {
      id: 'item-1',
      cart_id: 'cart-A',
      quantity: 2,
      created_at: '2026-12-05T10:00:00Z',
      products: { id: 'p1', title: 'Studio Mic', price_cents: 4500 },
      carts: {
        id: 'cart-A',
        nudge_discount_code: 'COMEBACK10',
        profiles: { full_name: 'Maya Lin', email: 'maya@example.com' },
      },
    },
    {
      id: 'item-2',
      cart_id: 'cart-A',
      quantity: 1,
      created_at: '2026-12-05T10:05:00Z',
      products: { id: 'p2', title: 'Pop Filter', price_cents: 1500 },
      carts: { id: 'cart-A', profiles: { full_name: 'Maya Lin', email: 'maya@example.com' } },
    },
  ]);

  assert.equal(grouped.length, 1);
  assert.equal(grouped[0]?.cartId, 'cart-A');
  assert.equal(grouped[0]?.itemCount, 3);
  assert.equal(grouped[0]?.totalCents, 10500);
  assert.equal(grouped[0]?.customerName, 'Maya Lin');
  assert.equal(grouped[0]?.nudgeDiscountCode, 'COMEBACK10');
});

test('mobile templates prioritize matching category and produce valid PageBuilderAST', () => {
  const ordered = getMobileTemplatesForCategory('electronics-tech');
  assert.equal(ordered[0]?.id, 'tech-obsidian');
  const ast = buildMobileTemplateAst({
    templateId: 'tech-obsidian',
    storeName: 'SonicLabs',
  });
  assert.equal(ast.theme.palette.primary, '#0F172A');
  assert.equal(ast.theme.palette.accent, '#2563EB');
  assert.ok(ast.pages.length >= 1);
});

test('composed mobile template ASTs: honest commerce trio on every template home', () => {
  for (const tpl of MOBILE_STORE_TEMPLATES) {
    const ast = buildMobileTemplateAst({ templateId: tpl.id, storeName: 'Trio Store' });
    const home = ast.pages.find((p) => p.slug === 'home');
    assert.ok(home, `home page missing for ${tpl.id}`);
    const trustBar = home!.sections.find((s) => s.id === 'sec-trust-bar');
    assert.ok(trustBar, `trust bar missing for ${tpl.id}`);
    assert.equal(trustBar!.type, 'stats_proof');
    assert.ok(
      home!.sections.some((s) => s.type === 'newsletter_banner'),
      `newsletter capture missing for ${tpl.id}`
    );
    assert.ok(
      !home!.sections.some((s) => s.type === 'faq_accordion' || s.type === 'testimonials' || s.type === 'countdown_promo'),
      `fabricated-content section composed for ${tpl.id}`
    );
  }
});

test('composed mobile template ASTs differ structurally across the catalog (the "same with different pictures" complaint, closed)', () => {
  const signatures = new Set<string>();
  for (const tpl of MOBILE_STORE_TEMPLATES) {
    const ast = buildMobileTemplateAst({ templateId: tpl.id, storeName: 'Variety Store' });
    const home = ast.pages.find((p) => p.slug === 'home')!;
    signatures.add(
      home.sections
        .filter((s) => s.visible)
        .map((s) => s.type)
        .join('->')
    );
  }
  assert.ok(signatures.size >= 3, `expected >=3 distinct home sequences, got ${signatures.size}`);
});

test('service templates compose booking-first DNA (quick-add OFF, quote-language lead form)', () => {
  const ast = buildMobileTemplateAst({ templateId: 'wellness-studio', storeName: 'Calm Studio' });
  const home = ast.pages.find((p) => p.slug === 'home')!;
  const booking = home.sections.find((s) => s.type === 'service_booking_cta');
  assert.ok(booking, 'booking CTA missing on the service template');
  const featured = home.sections.find((s) => s.type === 'featured_products')!;
  assert.equal(featured.props.title, 'Services & Packages');
  assert.equal(featured.props.showQuickAdd, false);
  const lead = home.sections.find((s) => s.type === 'lead_contact_form')!;
  assert.equal(lead.props.title, 'Request a Quote');
});

test('composed AST records the truthful templateId (no more "minimal-editorial" for everything)', () => {
  for (const tpl of MOBILE_STORE_TEMPLATES) {
    const ast = buildMobileTemplateAst({ templateId: tpl.id, storeName: 'Truth Store' });
    assert.equal(ast.templateId, tpl.id);
  }
});



test('pickDefaultSavedAddress prioritizes isDefault and handles empty arrays', () => {
  assert.equal(pickDefaultSavedAddress(undefined), undefined);
  assert.equal(pickDefaultSavedAddress([]), undefined);
  const picked = pickDefaultSavedAddress([
    { label: 'Office', isDefault: false },
    { label: 'Home', isDefault: true },
  ]);
  assert.equal(picked?.label, 'Home');
  const fallback = pickDefaultSavedAddress([{ label: 'First' }, { label: 'Second' }]);
  assert.equal(fallback?.label, 'First');
});

test('sanitizeCartQuantity clamps non-finite and negative quantities cleanly', () => {
  assert.equal(sanitizeCartQuantity(-3), 0);
  assert.equal(sanitizeCartQuantity(NaN), 0);
  assert.equal(sanitizeCartQuantity(2.9), 2);
});

test('computeCartSignature stays stable across ordering and changes on mutation', () => {
  const sigA = computeCartSignature([
    { productId: 'p2', variantId: null, quantity: 1 },
    { productId: 'p1', variantId: 'v1', quantity: 2, serviceSlot: { date: '2026-12-20', startTime: '09:00', endTime: '10:00' } },
  ]);
  const sigB = computeCartSignature([
    { productId: 'p1', variantId: 'v1', quantity: 2, serviceSlot: { date: '2026-12-20', startTime: '09:00', endTime: '10:00' } },
    { productId: 'p2', variantId: null, quantity: 1 },
  ]);
  const sigChanged = computeCartSignature([
    { productId: 'p1', variantId: 'v1', quantity: 3, serviceSlot: { date: '2026-12-20', startTime: '09:00', endTime: '10:00' } },
    { productId: 'p2', variantId: null, quantity: 1 },
  ]);
  assert.equal(sigA, sigB);
  assert.notEqual(sigA, sigChanged);
  assert.equal(computeCartSignature([]), 'empty');
});

test('mobile cart upsell helpers extract seeds, exclude cart/out-of-stock, and prioritize same store', () => {
  const seeds = selectMobileUpsellSeeds([
    { store: { id: 's1', name: 'Studio' }, items: [{ productId: 'p1', product: { slug: 'lamp-slug' } }] },
    { store: { id: 's2', name: 'Empty' }, items: [] },
  ]);
  assert.deepEqual(seeds, [{ storeId: 's1', storeName: 'Studio', seedSlugOrId: 'lamp-slug' }]);

  const picked = pickMobileCartUpsells({
    storeId: 's1',
    cartProductIds: new Set(['p1']),
    candidates: [
      { id: 'p1', storeId: 's1', slug: 'a', title: 'In Cart', priceCents: 1000, images: [], fulfillmentType: 'physical', trackInventory: true, stockQty: 4 },
      { id: 'p2', storeId: 's1', slug: 'b', title: 'Zero Stock', priceCents: 1000, images: [], fulfillmentType: 'physical', trackInventory: true, stockQty: 0 },
      { id: 'p3', storeId: 's2', slug: 'c', title: 'Other Store', priceCents: 1500, images: [], fulfillmentType: 'physical', trackInventory: true, stockQty: 2 },
      { id: 'p4', storeId: 's1', slug: 'd', title: 'Match Cable', priceCents: 1200, images: [], fulfillmentType: 'physical', trackInventory: true, stockQty: 3 },
      { id: 'p5', storeId: 's1', slug: 'e', title: 'Setup Service', priceCents: 3000, images: [], fulfillmentType: 'service', trackInventory: false, stockQty: 0 },
    ],
  });
  assert.equal(picked.sameStoreOnly, true);
  assert.deepEqual(picked.items.map((x) => x.id), ['p4', 'p5']);
  assert.equal(isDirectMobileUpsellAddEligible(picked.items[0]!), true);
  assert.equal(isDirectMobileUpsellAddEligible(picked.items[1]!), false);
});
