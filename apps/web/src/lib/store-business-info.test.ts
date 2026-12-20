import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleMapsUrl,
  buildTelHref,
  formatOpeningHours,
  formatStoreAddress,
  listConfiguredSocialLinks,
} from './store-business-info';

test('buildGoogleMapsUrl joins configured parts and URL-encodes the query', () => {
  const url = buildGoogleMapsUrl('House 12, Road 5, Dhanmondi', 'Dhaka', 'Bangladesh');
  assert.ok(url);
  assert.ok(url.startsWith('https://www.google.com/maps/search/?api=1&query='), url);
  assert.equal(
    decodeURIComponent(url.split('query=')[1] as string),
    'House 12, Road 5, Dhanmondi, Dhaka, Bangladesh',
  );
});

test('buildGoogleMapsUrl skips missing parts and returns null when nothing is set', () => {
  assert.equal(buildGoogleMapsUrl('High Street 1', null, null), 'https://www.google.com/maps/search/?api=1&query=High%20Street%201');
  assert.equal(buildGoogleMapsUrl(null, null, null), null);
  assert.equal(buildGoogleMapsUrl('   ', '', undefined), null);
});

test('formatStoreAddress joins the configured parts, ignoring blanks', () => {
  assert.equal(formatStoreAddress('12 Main St', 'Dhaka', 'Bangladesh'), '12 Main St, Dhaka, Bangladesh');
  assert.equal(formatStoreAddress(null, 'Dhaka', 'Bangladesh'), 'Dhaka, Bangladesh');
  assert.equal(formatStoreAddress(null, null, null), null);
});

test('buildTelHref passes strict E.164 and rejects anything else', () => {
  assert.equal(buildTelHref('+8801712345678'), 'tel:+8801712345678');
  assert.equal(buildTelHref('8801712345678'), null);
  assert.equal(buildTelHref('+88 017 1234 5678'), null);
  assert.equal(buildTelHref(null), null);
  assert.equal(buildTelHref(''), null);
});

test('formatOpeningHours collapses consecutive identical days into ranges', () => {
  const rows = [
    { day: 'mon', open: '09:00', close: '18:00' },
    { day: 'tue', open: '09:00', close: '18:00' },
    { day: 'wed', open: '09:00', close: '18:00' },
    { day: 'thu', open: '09:00', close: '18:00' },
    { day: 'fri', open: '09:00', close: '18:00' },
    { day: 'sun', open: '10:00', close: '16:00' },
  ];
  assert.deepEqual(formatOpeningHours(rows), [
    { label: 'Mon–Fri', hours: '09:00–18:00' },
    { label: 'Sun', hours: '10:00–16:00' },
  ]);
});

test('formatOpeningHours collapses a full identical week into "Every day"', () => {
  const rows = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => ({
    day,
    open: '00:00',
    close: '23:59',
  }));
  assert.deepEqual(formatOpeningHours(rows), [{ label: 'Every day', hours: '00:00–23:59' }]);
});

test('formatOpeningHours handles unsorted input, gaps and unknown days', () => {
  const rows = [
    { day: 'sat', open: '09:00', close: '13:00' },
    { day: 'mon', open: '09:00', close: '17:00' },
    { day: 'wed', open: '09:00', close: '17:00' },
    { day: 'nope', open: '01:00', close: '02:00' },
  ];
  assert.deepEqual(formatOpeningHours(rows), [
    { label: 'Mon', hours: '09:00–17:00' },
    { label: 'Wed', hours: '09:00–17:00' },
    { label: 'Sat', hours: '09:00–13:00' },
  ]);
  assert.deepEqual(formatOpeningHours(null), []);
  assert.deepEqual(formatOpeningHours([]), []);
  assert.deepEqual(formatOpeningHours([{ day: 'nope', open: '01:00', close: '02:00' }]), []);
});

test('formatOpeningHours does not merge across a gap in the middle of a week', () => {
  const rows = [
    { day: 'mon', open: '09:00', close: '18:00' },
    { day: 'tue', open: '09:00', close: '18:00' },
    { day: 'thu', open: '09:00', close: '18:00' },
    { day: 'fri', open: '09:00', close: '18:00' },
  ];
  assert.deepEqual(formatOpeningHours(rows), [
    { label: 'Mon–Tue', hours: '09:00–18:00' },
    { label: 'Thu–Fri', hours: '09:00–18:00' },
  ]);
});

test('listConfiguredSocialLinks returns configured platforms in canonical order with labels', () => {
  const links = {
    youtube: 'https://youtube.com/@aromacraft',
    instagram: 'https://instagram.com/aromacraft',
    tiktok: '',
  };
  assert.deepEqual(listConfiguredSocialLinks(links), [
    { platform: 'instagram', url: 'https://instagram.com/aromacraft', label: 'Instagram' },
    { platform: 'youtube', url: 'https://youtube.com/@aromacraft', label: 'YouTube' },
  ]);
  assert.deepEqual(listConfiguredSocialLinks(null), []);
  assert.deepEqual(listConfiguredSocialLinks({}), []);
});
