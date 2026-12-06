import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isEmailExistsError,
  mapAuthError,
  normalizeAuthEmail,
  validateSignInInput,
  validateSignUpInput,
} from './auth-utils';

test('normalizeAuthEmail trims whitespace and lowercases', () => {
  assert.equal(normalizeAuthEmail('  User.Name@Gmail.COM  '), 'user.name@gmail.com');
});

test('validateSignInInput validates email and non-empty password', () => {
  assert.equal(validateSignInInput('bad-email', 'secret'), 'Enter a valid email address.');
  assert.equal(validateSignInInput('user@example.com', ''), 'Enter your password.');
  assert.equal(validateSignInInput(' user@example.com ', 'x'), null);
});

test('validateSignUpInput requires 8+ char password consistently across all forms', () => {
  assert.match(
    validateSignUpInput({ email: 'a@b.com', password: '1234567', fullName: 'Alex' }) ?? '',
    /8 characters/
  );
  assert.equal(
    validateSignUpInput({
      email: 'alex@example.com',
      password: 'Password123',
      confirmPassword: 'Password124',
      fullName: 'Alex',
    }),
    'The two passwords do not match.'
  );
  assert.equal(
    validateSignUpInput({
      email: ' alex@example.com ',
      password: 'Password123',
      confirmPassword: 'Password123',
      fullName: 'Alex Chen',
    }),
    null
  );
});

test('mapAuthError normalizes provider and validation messages cleanly', () => {
  assert.match(mapAuthError('Invalid login credentials'), /Wrong email or password/);
  assert.match(mapAuthError('Email not confirmed'), /not confirmed yet/);
  assert.match(mapAuthError('User already registered'), /already exists/);
  assert.match(mapAuthError('over_email_send_rate_limit'), /Too many attempts/);
  assert.match(mapAuthError('Invalid request payload'), /8 characters/);
  assert.equal(isEmailExistsError(mapAuthError('User already registered')), true);
});
