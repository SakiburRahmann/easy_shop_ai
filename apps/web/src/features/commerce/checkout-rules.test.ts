import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_ADDRESS,
  addMinutesToTime,
  cardBrand,
  createIdempotencyKey,
  formatAddressLines,
  formatCardNumber,
  formatServiceSlot,
  isExpiryInFuture,
  itemsMissingServiceSlot,
  luhnValid,
  needsShippingAddress,
  parseAddress,
  todayIsoDate,
  validateAddress,
  validateCard,
} from './checkout-rules';

const validAddress = {
  label: 'Home',
  recipientName: 'Ada Lovelace',
  phone: '+1 555 0100',
  line1: '12 Analytical Way',
  city: 'London',
  postalCode: 'EC1 1AA',
  country: 'United Kingdom',
  isDefault: false,
};

test('validateAddress accepts a complete address and rejects each missing field', () => {
  assert.deepEqual(validateAddress(validAddress), {});
  const errors = validateAddress({ ...EMPTY_ADDRESS, label: 'Home' });
  assert.ok(errors.recipientName);
  assert.ok(errors.phone);
  assert.ok(errors.line1);
  assert.ok(errors.city);
  assert.ok(errors.postalCode);
  assert.ok(errors.country);
  assert.equal(validateAddress({ ...validAddress, phone: '12' }).phone !== undefined, true);
  assert.equal(validateAddress({ ...validAddress, postalCode: '' }).postalCode, 'Enter the postal code.');
});

test('parseAddress applies the shared schema defaults', () => {
  const parsed = parseAddress({ ...validAddress, label: undefined, isDefault: undefined });
  assert.ok(parsed);
  assert.equal(parsed.label, 'Home');
  assert.equal(parsed.isDefault, false);
  assert.equal(parseAddress({ recipientName: 'x' }), null);
});

test('formatAddressLines joins the parts without empty lines', () => {
  const lines = formatAddressLines(parseAddress(validAddress));
  assert.deepEqual(lines, [
    'Ada Lovelace',
    '12 Analytical Way',
    'London EC1 1AA',
    'United Kingdom',
    '+1 555 0100',
  ]);
  assert.deepEqual(formatAddressLines(null), []);
  assert.deepEqual(
    formatAddressLines({ ...validAddress, state: 'Greater London', line2: 'Flat 2' }).slice(1, 3),
    ['12 Analytical Way', 'Flat 2'],
  );
});

test('a shipping address is required only for physical goods', () => {
  assert.equal(needsShippingAddress([{ fulfillmentType: 'physical' }]), true);
  assert.equal(needsShippingAddress([{ fulfillmentType: 'digital' }, { fulfillmentType: 'service' }]), false);
  assert.equal(needsShippingAddress([]), false);
});

test('bookable services must carry a slot', () => {
  const missing = itemsMissingServiceSlot([
    { id: 'a', fulfillmentType: 'service', serviceSlot: null },
    { id: 'b', fulfillmentType: 'service', serviceSlot: { date: '2026-12-10', startTime: '10:00', endTime: '11:00' } },
    { id: 'c', fulfillmentType: 'physical', serviceSlot: null },
  ]);
  assert.deepEqual(missing, ['a']);
});

test('formatServiceSlot renders date or weekday with the time range', () => {
  assert.equal(
    formatServiceSlot({ date: '2026-12-10', startTime: '10:00', endTime: '11:00' }),
    'Dec 10, 2026 · 10:00 – 11:00',
  );
  assert.equal(formatServiceSlot({ dayOfWeek: 1, startTime: '09:00', endTime: '09:30' }), 'Mondays · 09:00 – 09:30');
  assert.equal(formatServiceSlot(null), '');
  assert.equal(formatServiceSlot({ startTime: '', endTime: '' }), '');
});

test('Luhn validation and card formatting', () => {
  assert.equal(luhnValid('4242424242424242'), true);
  assert.equal(luhnValid('4242 4242 4242 4242'), true);
  assert.equal(luhnValid('4242424242424241'), false);
  assert.equal(luhnValid('123'), false);
  assert.equal(formatCardNumber('4242424242424242'), '4242 4242 4242 4242');
  assert.equal(formatCardNumber('4242-4242'), '4242 4242');
  assert.equal(cardBrand('4242424242424242'), 'visa');
  assert.equal(cardBrand('5555555555554444'), 'mastercard');
  assert.equal(cardBrand('378282246310005'), 'amex');
  assert.equal(cardBrand('6011111111111117'), 'other');
});

test('card expiry must be a real month in the future', () => {
  const now = new Date('2026-12-04T12:00:00Z');
  assert.equal(isExpiryInFuture('12/26', now), true);
  assert.equal(isExpiryInFuture('01/27', now), true);
  assert.equal(isExpiryInFuture('11/26', now), false);
  assert.equal(isExpiryInFuture('13/26', now), false);
  assert.equal(isExpiryInFuture('12/2027', now), true);
});

test('validateCard reports every invalid field', () => {
  const errors = validateCard(
    { number: '4242424242424241', holderName: ' ', expiry: '11/20', cvc: '1' },
    new Date('2026-12-04T12:00:00Z'),
  );
  assert.ok(errors.number);
  assert.ok(errors.holderName);
  assert.ok(errors.expiry);
  assert.ok(errors.cvc);
  assert.deepEqual(
    validateCard(
      { number: '4242424242424242', holderName: 'Ada', expiry: '12/30', cvc: '123' },
      new Date('2026-12-04T12:00:00Z'),
    ),
    {},
  );
  assert.ok(validateCard({ number: '378282246310005', holderName: 'Ada', expiry: '12/30', cvc: '123' }).cvc);
});

test('idempotency keys are long enough and unique per attempt', () => {
  const a = createIdempotencyKey();
  const b = createIdempotencyKey();
  assert.ok(a.length >= 8 && a.length <= 128);
  assert.notEqual(a, b);
});

test('service end times roll over midnight correctly', () => {
  assert.equal(addMinutesToTime('10:00', 90), '11:30');
  assert.equal(addMinutesToTime('23:30', 60), '00:30');
  assert.equal(addMinutesToTime('9:05', 25), '09:30');
  assert.equal(addMinutesToTime('later', 30), 'later');
});

test('todayIsoDate uses the local calendar date', () => {
  assert.equal(todayIsoDate(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(todayIsoDate(new Date(2026, 11, 4, 0, 1)), '2026-12-04');
});
