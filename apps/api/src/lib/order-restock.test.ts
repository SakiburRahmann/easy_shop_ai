import test from 'node:test';
import assert from 'node:assert/strict';
import { selectPhysicalRestockArgs } from './order-restock.js';

test('selectPhysicalRestockArgs skips digital and service lines and invalid quantities (SEC-10)', () => {
  const args = selectPhysicalRestockArgs([
    { product_id: 'prod-phys', variant_id: 'var-1', quantity: 2, fulfillment_type: 'physical' },
    { product_id: 'prod-dig', variant_id: null, quantity: 3, fulfillment_type: 'digital' },
    { product_id: 'prod-svc', variant_id: '', quantity: 1, fulfillment_type: 'service' },
    { product_id: 'prod-zero', variant_id: null, quantity: 0, fulfillment_type: 'physical' },
    { product_id: 'prod-neg', variant_id: null, quantity: -2, fulfillment_type: 'physical' },
    { product_id: 'prod-legacy', variant_id: null, quantity: 1 },
  ]);

  assert.deepEqual(args, [
    { p_product_id: 'prod-phys', p_variant_id: 'var-1', p_quantity: 2 },
    { p_product_id: 'prod-legacy', p_variant_id: null, p_quantity: 1 },
  ]);
});
