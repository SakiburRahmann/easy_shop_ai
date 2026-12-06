import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canAccessAdminConsole,
  canAccessSellerStudio,
  validatePasswordChangeInput,
  validateProfileUpdateInput,
} from './account-profile-helpers';

test('validateProfileUpdateInput trims fields and converts blank phone to null', () => {
  assert.deepEqual(validateProfileUpdateInput({ fullName: '  Alex Chen  ', phone: '   ' }), {
    ok: true,
    payload: { fullName: 'Alex Chen', phone: null },
  });
  assert.deepEqual(
    validateProfileUpdateInput({ fullName: 'Alex Chen', phone: ' +1 555-0100 ' }),
    {
      ok: true,
      payload: { fullName: 'Alex Chen', phone: '+1 555-0100' },
    }
  );
});

test('validateProfileUpdateInput rejects empty name or oversized values', () => {
  assert.deepEqual(validateProfileUpdateInput({ fullName: '   ', phone: '' }), {
    ok: false,
    error: 'Full name cannot be empty.',
  });
  assert.deepEqual(validateProfileUpdateInput({ fullName: 'a'.repeat(121), phone: '' }), {
    ok: false,
    error: 'Full name must be 120 characters or fewer.',
  });
  assert.deepEqual(validateProfileUpdateInput({ fullName: 'Alex', phone: '1'.repeat(41) }), {
    ok: false,
    error: 'Phone number must be 40 characters or fewer.',
  });
});

test('validatePasswordChangeInput checks length and confirmation match', () => {
  assert.equal(
    validatePasswordChangeInput({ newPassword: 'short', confirmPassword: 'short' }),
    'Use a password with at least 8 characters.'
  );
  assert.equal(
    validatePasswordChangeInput({ newPassword: 'a'.repeat(73), confirmPassword: 'a'.repeat(73) }),
    'Password must be 72 characters or fewer.'
  );
  assert.equal(
    validatePasswordChangeInput({ newPassword: 'ValidPass123!', confirmPassword: 'Different123!' }),
    'The two passwords do not match.'
  );
  assert.equal(
    validatePasswordChangeInput({ newPassword: 'ValidPass123!', confirmPassword: 'ValidPass123!' }),
    null
  );
});

test('role access helpers gate Seller Studio and Super Admin console cleanly', () => {
  assert.equal(canAccessSellerStudio('customer'), false);
  assert.equal(canAccessSellerStudio('seller'), true);
  assert.equal(canAccessSellerStudio('super_admin'), true);

  assert.equal(canAccessAdminConsole('customer'), false);
  assert.equal(canAccessAdminConsole('seller'), false);
  assert.equal(canAccessAdminConsole('super_admin'), true);
});
