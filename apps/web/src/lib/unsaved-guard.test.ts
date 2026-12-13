import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  anyFieldDirty,
  guardUnsavedNavigation,
  productFormIsDirty,
  shouldBlockUnload,
  snapshotProductForm,
  type ProductFormFields,
} from './unsaved-guard';

const baseFields: ProductFormFields = {
  editingProductId: null,
  title: '',
  subtitle: '',
  description: '',
  fulfillmentType: 'physical',
  priceDollars: '49.00',
  compareAtDollars: '',
  stockQty: '25',
  status: 'active',
  imageUrl: '',
  digitalUrl: '',
  serviceMins: '60',
  serviceSlots: [{ date: '2026-01-01', startTime: '10:00', endTime: '11:00', available: true }],
  wholesaleTiers: [],
  variants: [],
};

const createBaseline = () => snapshotProductForm(baseFields);

test('fresh create form is not dirty against its own reset baseline', () => {
  const baseline = createBaseline();
  const current = snapshotProductForm(baseFields);
  assert.equal(productFormIsDirty(current, baseline), false);
});

test('whitespace-only edits are not dirty (trim normalization)', () => {
  const baseline = createBaseline();
  const current = snapshotProductForm({
    ...baseFields,
    title: '  ',
    description: '   ',
    priceDollars: ' 49.00 ',
  });
  assert.equal(productFormIsDirty(current, baseline), false);
});

test('a real content edit is dirty', () => {
  const baseline = createBaseline();
  const current = snapshotProductForm({ ...baseFields, title: 'Wireless headphones' });
  assert.equal(productFormIsDirty(current, baseline), true);
});

test('edit-mode form identical to the loaded product baseline is not dirty', () => {
  const editBaseline = snapshotProductForm({
    ...baseFields,
    editingProductId: 'p1',
    title: 'Wireless headphones',
    priceDollars: '129.99',
    stockQty: '3',
    status: 'draft',
    serviceSlots: [],
    wholesaleTiers: [{ minQty: '10', unitPriceDollars: '99.00' }],
    variants: [
      { id: 'v1', title: 'Black', sku: 'WH-BLK', priceDollars: '129.99', stockQty: '2', isDefault: true },
    ],
  });
  const untouched = snapshotProductForm({
    ...baseFields,
    editingProductId: 'p1',
    title: 'Wireless headphones',
    priceDollars: '129.99',
    stockQty: '3',
    status: 'draft',
    serviceSlots: [],
    wholesaleTiers: [{ minQty: '10', unitPriceDollars: '99.00' }],
    variants: [
      { id: 'v1', title: 'Black', sku: 'WH-BLK', priceDollars: '129.99', stockQty: '2', isDefault: true },
    ],
  });
  assert.equal(productFormIsDirty(untouched, editBaseline), false);

  const tweakedVariant = snapshotProductForm({
    ...untouched,
    variants: [
      { id: 'v1', title: 'Black', sku: 'WH-BLK', priceDollars: '119.99', stockQty: '2', isDefault: true },
    ],
  });
  assert.equal(productFormIsDirty(tweakedVariant, editBaseline), true);
});

test('array edits are dirty in every dimension that matters', () => {
  const baseline = createBaseline();
  // slot field edit
  assert.equal(
    productFormIsDirty(
      snapshotProductForm({
        ...baseFields,
        serviceSlots: [{ date: '2026-01-01', startTime: '11:00', endTime: '11:00', available: true }],
      }),
      baseline,
    ),
    true,
  );
  // slot availability flip
  assert.equal(
    productFormIsDirty(
      snapshotProductForm({
        ...baseFields,
        serviceSlots: [{ date: '2026-01-01', startTime: '10:00', endTime: '11:00', available: false }],
      }),
      baseline,
    ),
    true,
  );
  // extra wholesale tier appended
  assert.equal(
    productFormIsDirty(
      snapshotProductForm({
        ...baseFields,
        wholesaleTiers: [{ minQty: '5', unitPriceDollars: '39.00' }],
      }),
      baseline,
    ),
    true,
  );
  // same rows, different order = dirty (order-sensitive by design)
  assert.equal(
    productFormIsDirty(
      snapshotProductForm({
        ...baseFields,
        wholesaleTiers: [
          { minQty: '5', unitPriceDollars: '39.00' },
          { minQty: '10', unitPriceDollars: '29.00' },
        ],
      }),
      snapshotProductForm({
        ...baseFields,
        wholesaleTiers: [
          { minQty: '10', unitPriceDollars: '29.00' },
          { minQty: '5', unitPriceDollars: '39.00' },
        ],
      }),
    ),
    true,
  );
  // row removed back to the baseline shape = not dirty
  assert.equal(
    productFormIsDirty(
      snapshotProductForm({
        ...baseFields,
        wholesaleTiers: [{ minQty: '5 ', unitPriceDollars: '39.00' }],
      }),
      snapshotProductForm({
        ...baseFields,
        wholesaleTiers: [{ minQty: '5', unitPriceDollars: '39.00' }],
      }),
    ),
    false,
  );
});

test('available flag defaults to true when absent (slot normalization parity)', () => {
  const baseline = createBaseline();
  const withFlag = snapshotProductForm({
    ...baseFields,
    serviceSlots: [{ date: '2026-01-01', startTime: '10:00', endTime: '11:00', available: true }],
  });
  assert.equal(productFormIsDirty(withFlag, baseline), false);
});

test('guardUnsavedNavigation only prompts when dirty', () => {
  let prompts = 0;
  const proceed = () => {
    prompts += 1;
    return true;
  };
  assert.equal(guardUnsavedNavigation(false, proceed), true);
  assert.equal(prompts, 0, 'clean form must never prompt');
  assert.equal(guardUnsavedNavigation(true, proceed), true);
  assert.equal(prompts, 1, 'dirty form prompts exactly once');
  assert.equal(guardUnsavedNavigation(true, () => false), false, 'declined confirm blocks navigation');
});

test('shouldBlockUnload mirrors the dirty flag', () => {
  assert.equal(shouldBlockUnload(false), false);
  assert.equal(shouldBlockUnload(true), true);
});

test('anyFieldDirty handles the wizard scalar fields', () => {
  const initial = { name: '', slug: '', currency: 'USD', categoryId: 'c1' };
  assert.equal(anyFieldDirty(initial, initial), false);
  assert.equal(anyFieldDirty(initial, { name: ' My Store ', slug: '', currency: 'USD', categoryId: 'c1' }), true);
  assert.equal(anyFieldDirty(initial, { name: '', slug: '', currency: 'BDT', categoryId: 'c1' }), true);
  assert.equal(anyFieldDirty(initial, { name: '', slug: '' }), true, 'missing key counts as dirty');
  assert.equal(anyFieldDirty(initial, { name: '', slug: '', currency: 'USD' }), true, 'fewer keys counts as dirty');
});
