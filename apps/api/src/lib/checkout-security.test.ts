import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertOrderBelongsToCustomer,
  buildCustomerIdempotencyKeys,
  scopeCheckoutIdempotencyKey,
} from './checkout-security.js';
import { ApiError } from './errors.js';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

test('scopeCheckoutIdempotencyKey isolates identical raw keys across customers', () => {
  const keyA = scopeCheckoutIdempotencyKey(USER_A, 'checkout-order-1');
  const keyB = scopeCheckoutIdempotencyKey(USER_B, 'checkout-order-1');
  assert.notEqual(keyA, keyB);
  assert.equal(keyA, `${USER_A}:checkout-order-1`);
  assert.equal(scopeCheckoutIdempotencyKey(USER_A, keyA), keyA);
});

test('buildCustomerIdempotencyKeys includes scoped key and trimmed legacy key', () => {
  assert.deepEqual(buildCustomerIdempotencyKeys(USER_A, '  order-99  '), [
    `${USER_A}:order-99`,
    'order-99',
  ]);
  assert.deepEqual(buildCustomerIdempotencyKeys(USER_A, `${USER_A}:order-99`), [
    `${USER_A}:order-99`,
  ]);
});

test('assertOrderBelongsToCustomer allows matching owner and fails closed on mismatch', () => {
  assert.doesNotThrow(() => {
    assertOrderBelongsToCustomer({ id: 'o1', customer_id: USER_A }, USER_A);
  });

  assert.throws(
    () => {
      assertOrderBelongsToCustomer({ id: 'o1', customer_id: USER_B }, USER_A);
    },
    (err: unknown) => err instanceof ApiError && err.status === 409 && err.code === 'IDEMPOTENCY_CONFLICT'
  );

  assert.throws(
    () => {
      assertOrderBelongsToCustomer({ id: 'o1' }, USER_A);
    },
    (err: unknown) => err instanceof ApiError && err.status === 409 && err.code === 'IDEMPOTENCY_CONFLICT'
  );
});
