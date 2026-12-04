import assert from 'node:assert/strict';
import test from 'node:test';
import { formatMoney, formatSignedMoney, formatDate, formatDateTime, percentOff, pluralize, normalizeCurrency, shortOrderNumber } from './format';

test('formatMoney renders integer cents in the given currency', () => {
  assert.equal(formatMoney(123456), '$1,234.56');
  assert.equal(formatMoney(0), '$0.00');
  assert.equal(formatMoney(5), '$0.05');
  assert.equal(formatMoney(123456, 'EUR'), '€1,234.56');
  assert.equal(formatMoney(123456, 'gbp'), '£1,234.56');
  // Amounts are always hundredths, including for zero-decimal currencies.
  assert.equal(formatMoney(123456, 'JPY'), '¥1,234.56');
});

test('formatMoney tolerates bad input instead of throwing', () => {
  assert.equal(formatMoney(Number.NaN), '$0.00');
  assert.equal(formatMoney(1000, ''), '$10.00');
  assert.equal(formatMoney(1000, 'not-a-code'), '$10.00');
  // Intl separates an alphabetic code from the amount with a non-breaking space.
  assert.equal(formatMoney(1000, 'XYZ'), 'XYZ\u00A010.00');
  assert.equal(formatMoney(-1250), '-$12.50');
  assert.equal(normalizeCurrency(' usd '), 'USD');
  assert.equal(normalizeCurrency(null), 'USD');
});

test('formatSignedMoney marks discounts and refunds', () => {
  assert.equal(formatSignedMoney(-1250), '-$12.50');
  assert.equal(formatSignedMoney(300), '+$3.00');
  assert.equal(formatSignedMoney(0), '$0.00');
});

test('date formatting is deterministic and passes unknown values through', () => {
  assert.equal(formatDate('2026-12-04T10:00:00Z'), 'Dec 4, 2026');
  assert.equal(formatDateTime('2026-12-04T15:45:00Z'), 'Dec 4, 2026, 3:45 PM');
  assert.equal(formatDate('not a date'), 'not a date');
});

test('percentOff never reports a negative discount', () => {
  assert.equal(percentOff(7500, 10000), 25);
  assert.equal(percentOff(10000, 10000), 0);
  assert.equal(percentOff(12000, 10000), 0);
  assert.equal(percentOff(5000, null), 0);
  assert.equal(percentOff(5000, undefined), 0);
});

test('pluralize and shortOrderNumber', () => {
  assert.equal(pluralize(1, 'item'), '1 item');
  assert.equal(pluralize(3, 'item'), '3 items');
  assert.equal(pluralize(2, 'box', 'boxes'), '2 boxes');
  assert.equal(shortOrderNumber('ES-2026-000001'), 'ES-2026-000001');
  assert.equal(shortOrderNumber('ES-20261204-000000000123'), '…000000000123');
});
