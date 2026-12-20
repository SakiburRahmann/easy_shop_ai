import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMapsLink,
  buildOsmDirectionsUrl,
  buildOsmEmbedUrl,
  buildTelLink,
  formatOpeningHours,
  buildSocialLinks,
  hasBusinessInfo,
} from './business-info';

// Business info display helpers (owner directive 09:28Z slice). The honesty
// contract under test: unset/invalid input yields null/[] — callers render
// NOTHING, the platform never fabricates business info for a store.

test('buildMapsLink returns a search URL only for a real address', () => {
  const href = buildMapsLink('House 12, Road 5, Dhanmondi, Dhaka 1205');
  assert.ok(href?.startsWith('https://www.google.com/maps/search/?api=1&query='));
  assert.ok(href!.includes(encodeURIComponent('Dhanmondi')));
  assert.equal(buildMapsLink('   '), null);
  assert.equal(buildMapsLink(null), null);
  assert.equal(buildMapsLink(undefined), null);
  assert.equal(buildMapsLink('x'.repeat(281)), null); // over the API bound — no render
  assert.ok(buildMapsLink('x'.repeat(280)));
});

test('buildMapsLink percent-encodes hostile address text (no raw specials in URL)', () => {
  const href = buildMapsLink('12 Main St <script>&"?"');
  assert.ok(href && !href!.includes('<script>'));
  assert.ok(href?.includes(encodeURIComponent('<script>')));
});

test('buildTelLink accepts E.164 only', () => {
  assert.equal(buildTelLink('+8801712345678'), 'tel:+8801712345678');
  assert.equal(buildTelLink('01712345678'), null); // no country code — no tel link
  assert.equal(buildTelLink('not-a-phone'), null);
  assert.equal(buildTelLink(null), null);
  assert.equal(buildTelLink(''), null);
});

test('formatOpeningHours renders only configured days and never invents rows', () => {
  const rows = formatOpeningHours([
    { day: 1, closed: false, open: '09:00', close: '17:30' },
    { day: 0, closed: true },
  ]);
  assert.deepEqual(rows, [
    { dayName: 'Monday', label: '09:00–17:30' },
    { dayName: 'Sunday', label: 'Closed' },
  ]);
  // Days the seller never configured are absent — not rendered as fabricated "Closed".
  assert.deepEqual(formatOpeningHours([{ day: 3, closed: false, open: '10:00', close: '18:00' }]), [
    { dayName: 'Wednesday', label: '10:00–18:00' },
  ]);
});

test('formatOpeningHours drops junk rows and degrades to null, never repairs', () => {
  assert.equal(formatOpeningHours([{ day: 9, closed: false, open: '09:00', close: '17:00' }]), null); // day out of range
  assert.equal(formatOpeningHours([{ day: 1, closed: false, open: '9am', close: '5pm' }]), null); // bad format
  assert.equal(formatOpeningHours([{ day: 1, closed: false, open: '17:00', close: '09:00' }]), null); // close before open
  assert.equal(formatOpeningHours([{ day: 1, closed: false, open: '17:00', close: '17:00' }]), null); // equal = reject
  assert.equal(formatOpeningHours([null, undefined, {}] as never), null); // hostile junk
  assert.equal(formatOpeningHours(null), null);
  assert.equal(formatOpeningHours(undefined), null);
  assert.equal(formatOpeningHours('weekdays' as never), null);
});

test('buildSocialLinks keeps known platforms with https URLs only', () => {
  const links = buildSocialLinks([
    { platform: 'instagram', url: 'https://instagram.com/shop' },
    { platform: 'x', url: 'http://x.com/shop' }, // non-https — dropped
    { platform: 'myspace', url: 'https://myspace.com/shop' }, // unknown — dropped
    { platform: 'youtube', url: 'javascript:alert(1)' }, // scheme trick — dropped
  ]);
  assert.deepEqual(links, [{ platform: 'instagram', label: 'Instagram', href: 'https://instagram.com/shop' }]);
  assert.equal(buildSocialLinks(null), null);
  assert.equal(buildSocialLinks([{ platform: 'instagram', url: '' }]), null);
  assert.equal(buildSocialLinks([{ platform: 'instagram', url: 'https://x.invalid/' + 'a'.repeat(3000) }]), null);
});

test('hasBusinessInfo is true only when at least one field is configured', () => {
  assert.equal(hasBusinessInfo({}), false);
  assert.equal(hasBusinessInfo({ addressText: '  ', openingHours: [], socialLinks: [] }), false);
  assert.equal(hasBusinessInfo({ addressText: 'Dhaka' }), true);
  assert.equal(hasBusinessInfo({ phone: '+8801712345678' }), true);
  assert.equal(hasBusinessInfo({ openingHours: [{ day: 1, closed: true }] }), true);
  assert.equal(hasBusinessInfo({ socialLinks: [{ platform: 'x', url: 'https://x.com/a' }] }), true);
});

test('buildOsmEmbedUrl requires both finite coordinates in WGS-84 bounds (migration 2024)', () => {
  assert.equal(buildOsmEmbedUrl(null, 90), null);
  assert.equal(buildOsmEmbedUrl(23, null), null);
  assert.equal(buildOsmEmbedUrl(undefined, undefined), null);
  assert.equal(buildOsmEmbedUrl(NaN, 90), null);
  assert.equal(buildOsmEmbedUrl(95, 90), null);
  assert.equal(buildOsmEmbedUrl(23, -200), null);
});

test('buildOsmEmbedUrl embeds a bbox centered on the pin with a marker', () => {
  const url = buildOsmEmbedUrl(23.810332, 90.412518);
  assert.ok(url);
  assert.ok(url.startsWith('https://www.openstreetmap.org/export/embed.html?bbox='), url);
  const params = new URLSearchParams(url.split('?')[1] ?? '');
  const [minLng = 0, minLat = 0, maxLng = 0, maxLat = 0] = (params.get('bbox') ?? '').split(',').map(Number);
  assert.ok(minLng < 90.412518 && maxLng > 90.412518, 'bbox spans the pin longitude');
  assert.ok(minLat < 23.810332 && maxLat > 23.810332, 'bbox spans the pin latitude');
  assert.equal(params.get('marker'), '23.810332,90.412518');
  assert.equal(params.get('layer'), 'mapnik');
});

test('buildOsmDirectionsUrl builds an OSM link only for valid coordinates', () => {
  assert.equal(buildOsmDirectionsUrl(null, null), null);
  assert.equal(buildOsmDirectionsUrl(91, 0), null);
  const url = buildOsmDirectionsUrl(23.810332, 90.412518);
  assert.ok(url);
  assert.ok(url.includes('#map=17/23.810332/90.412518'), url);
});
