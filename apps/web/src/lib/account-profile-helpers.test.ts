import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessAdminConsole,
  canAccessSellerStudio,
  formatAccountRoleLabel,
  validatePasswordChangeInput,
  validateProfileUpdateInput,
} from './account-profile-helpers';

test('validateProfileUpdateInput trims values and enforces length/presence bounds', () => {
  const ok = validateProfileUpdateInput({ fullName: '  Ada Lovelace ', phone: ' +15550100 ' });
  assert.equal(ok.valid, true);
  assert.equal(ok.fullName, 'Ada Lovelace');
  assert.equal(ok.phone, '+15550100');

  assert.equal(validateProfileUpdateInput({ fullName: '   ', phone: '' }).valid, false);
  assert.equal(
    validateProfileUpdateInput({ fullName: 'Ada', phone: '1'.repeat(33) }).valid,
    false,
  );
});

test('validatePasswordChangeInput requires minimum length and matching confirmation', () => {
  assert.equal(
    validatePasswordChangeInput({ newPassword: 'short', confirmPassword: 'short' }).valid,
    false,
  );
  assert.equal(
    validatePasswordChangeInput({ newPassword: 'Password123', confirmPassword: 'Password124' })
      .valid,
    false,
  );
  assert.equal(
    validatePasswordChangeInput({ newPassword: 'Password123', confirmPassword: 'Password123' })
      .valid,
    true,
  );
});

test('role access gates and labels behave accurately', () => {
  assert.equal(canAccessSellerStudio('customer'), false);
  assert.equal(canAccessSellerStudio('seller'), true);
  assert.equal(canAccessSellerStudio('super_admin'), true);
  assert.equal(canAccessAdminConsole('seller'), false);
  assert.equal(canAccessAdminConsole('super_admin'), true);
  assert.equal(formatAccountRoleLabel('super_admin'), 'Super Admin');
  assert.equal(formatAccountRoleLabel('seller'), 'Seller');
  assert.equal(formatAccountRoleLabel('customer'), 'Customer');
});
