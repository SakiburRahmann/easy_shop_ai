import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyAuthMessage,
  friendlyAuthMessage,
  friendlyResetMessage,
} from './auth-errors.js';

test('classifyAuthMessage maps GoTrue + Worker error messages to stable codes', () => {
  assert.equal(classifyAuthMessage('Email not confirmed'), 'EMAIL_NOT_CONFIRMED');
  assert.equal(classifyAuthMessage('Invalid login credentials'), 'INVALID_CREDENTIALS');
  assert.equal(classifyAuthMessage('User already registered'), 'EMAIL_EXISTS');
  assert.equal(classifyAuthMessage('EMAIL_EXISTS'), 'EMAIL_EXISTS');
  assert.equal(classifyAuthMessage('Duplicate key violation on profiles.email'), 'EMAIL_EXISTS');
  assert.equal(classifyAuthMessage('Too many requests'), 'RATE_LIMITED');
  assert.equal(classifyAuthMessage('over_email_send_rate_limit: 2 emails per HOUR'), 'RATE_LIMITED');
  assert.equal(classifyAuthMessage('Password should be at least 8 characters'), 'VALIDATION');
  assert.equal(classifyAuthMessage('Something unexpected'), 'UNKNOWN');
  assert.equal(classifyAuthMessage(''), 'UNKNOWN');
});

test('friendlyAuthMessage keeps definitive API answers but softens known dead-ends', () => {
  assert.equal(
    friendlyAuthMessage('Invalid login credentials'),
    'Wrong email or password. Please double-check and try again, or use Forgot password.'
  );
  assert.equal(
    friendlyAuthMessage('User already registered'),
    'An account with this email already exists. Please sign in instead.'
  );
  assert.equal(
    friendlyAuthMessage('Email not confirmed'),
    'Your email is not confirmed yet. Try creating the account again to confirm it automatically.'
  );
  // Unknown messages must pass through verbatim (never masked).
  assert.equal(friendlyAuthMessage('HTTP 502 upstream'), 'HTTP 502 upstream');
});

test('friendlyResetMessage explains the built-in SMTP 2/hour cap', () => {
  assert.equal(
    friendlyResetMessage('over_email_send_rate_limit'),
    'Reset emails are limited to 2 per hour. Please wait a bit and try again.'
  );
  assert.equal(
    friendlyResetMessage('invalid email address'),
    'Enter a valid email address to receive a reset link.'
  );
});
