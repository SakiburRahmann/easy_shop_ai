import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OpeningHoursSchema,
  SocialLinksSchema,
  UpdateStoreSchema,
  isSocialProfileUrl,
} from './schemas.js';

// ---------------------------------------------------------------------------
// Opening hours (OWNER-BIZSITE-PARITY slice 3, migration 2023 opening_hours)
// ---------------------------------------------------------------------------

const HOUR = (day: string, open: string, close: string) => ({ day, open, close });

test('openingHours accepts a valid week and normalizes nothing away', () => {
  const parsed = OpeningHoursSchema.parse([
    HOUR('mon', '09:00', '18:00'),
    HOUR('tue', '09:00', '18:00'),
    HOUR('sat', '10:00', '14:00'),
  ]);
  assert.equal(parsed.length, 3);
});

test('openingHours rejects unknown days, bad times and overnight spans', () => {
  assert.equal(OpeningHoursSchema.safeParse([HOUR('monday', '09:00', '18:00')]).success, false);
  assert.equal(OpeningHoursSchema.safeParse([HOUR('mon', '9:00', '18:00')]).success, false);
  assert.equal(OpeningHoursSchema.safeParse([HOUR('mon', '24:00', '23:00')]).success, false);
  // close must be after open (no overnight spans)
  assert.equal(OpeningHoursSchema.safeParse([HOUR('mon', '18:00', '09:00')]).success, false);
  assert.equal(OpeningHoursSchema.safeParse([HOUR('mon', '10:00', '10:00')]).success, false);
});

test('openingHours rejects duplicate days and more than 7 rows', () => {
  assert.equal(
    OpeningHoursSchema.safeParse([HOUR('mon', '09:00', '18:00'), HOUR('mon', '10:00', '12:00')]).success,
    false,
  );
  const eight = ['mon', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d, i) =>
    HOUR(d, `0${i}:00`, '12:00'),
  );
  assert.equal(OpeningHoursSchema.safeParse(eight).success, false);
});

test('openingHours accepts an empty array (vacuous refine) — API maps it to null', () => {
  assert.equal(OpeningHoursSchema.safeParse([]).success, true);
});

// ---------------------------------------------------------------------------
// Social links (allowlisted platform profile URLs only)
// ---------------------------------------------------------------------------

test('isSocialProfileUrl allows only https profile URLs on the platform host', () => {
  assert.equal(isSocialProfileUrl('instagram', 'https://instagram.com/aromacraft'), true);
  assert.equal(isSocialProfileUrl('instagram', 'https://www.instagram.com/aromacraft/'), true);
  assert.equal(isSocialProfileUrl('x', 'https://x.com/aromacraft'), true);
  assert.equal(isSocialProfileUrl('twitter', 'https://twitter.com/aromacraft'), true);
  assert.equal(isSocialProfileUrl('facebook', 'https://facebook.com/aromacraft'), true);
  assert.equal(isSocialProfileUrl('youtube', 'https://youtube.com/@aromacraft'), true);
  // http is not https
  assert.equal(isSocialProfileUrl('instagram', 'http://instagram.com/aromacraft'), false);
  // wrong platform host entirely
  assert.equal(isSocialProfileUrl('instagram', 'https://example.com/aromacraft'), false);
  assert.equal(isSocialProfileUrl('instagram', 'https://instagrm.com/aromacraft'), false);
  // the platform root alone is not a profile
  assert.equal(isSocialProfileUrl('instagram', 'https://instagram.com/'), false);
  // script / credential tricks
  assert.equal(isSocialProfileUrl('instagram', 'javascript:alert(1)'), false);
  assert.equal(isSocialProfileUrl('instagram', 'https://instagram.com.evil.com/a'), false);
  // unknown platform
  assert.equal(isSocialProfileUrl('mastodon', 'https://mastodon.social/@a'), false);
});

test('SocialLinksSchema is strict — unknown platforms are rejected', () => {
  assert.equal(
    SocialLinksSchema.safeParse({ instagram: 'https://instagram.com/a', mastodon: 'https://mastodon.social/@a' })
      .success,
    false,
  );
  assert.equal(SocialLinksSchema.safeParse({}).success, true);
});

test('SocialLinksSchema validates each platform URL against its own host', () => {
  assert.equal(SocialLinksSchema.safeParse({ tiktok: 'https://tiktok.com/@shop' }).success, true);
  assert.equal(SocialLinksSchema.safeParse({ tiktok: 'https://instagram.com/shop' }).success, false);
  assert.equal(SocialLinksSchema.safeParse({ linkedin: 'https://linkedin.com/company/easyshop' }).success, true);
});

// ---------------------------------------------------------------------------
// UpdateStoreSchema business-info integration (nullable-optional contract)
// ---------------------------------------------------------------------------

test('UpdateStoreSchema accepts business info, nulls clear, omit leaves unchanged', () => {
  const ok = UpdateStoreSchema.safeParse({
    contactPhone: '+8801712345678',
    addressLine: 'House 12, Road 5, Dhanmondi',
    addressCity: 'Dhaka',
    addressCountry: 'Bangladesh',
    openingHours: [HOUR('mon', '09:00', '18:00')],
    socialLinks: { instagram: 'https://instagram.com/aromacraft' },
  });
  assert.equal(ok.success, true);

  // null clears every field
  const cleared = UpdateStoreSchema.parse({
    contactPhone: null,
    addressLine: null,
    addressCity: null,
    addressCountry: null,
    openingHours: null,
    socialLinks: null,
  });
  assert.equal(cleared.contactPhone, null);
  assert.equal(cleared.openingHours, null);
  assert.equal(cleared.socialLinks, null);

  // omit = unchanged (absent keys stay absent)
  const untouched = UpdateStoreSchema.parse({ seoTitle: 'x' });
  assert.equal('contactPhone' in untouched, false);
});

test('UpdateStoreSchema rejects malformed business info', () => {
  assert.equal(UpdateStoreSchema.safeParse({ contactPhone: '01712345678' }).success, false);
  assert.equal(UpdateStoreSchema.safeParse({ contactPhone: '+880 1712 345678' }).success, false);
  assert.equal(UpdateStoreSchema.safeParse({ addressLine: '' }).success, false);
  assert.equal(UpdateStoreSchema.safeParse({ addressLine: 'x'.repeat(201) }).success, false);
  assert.equal(
    UpdateStoreSchema.safeParse({ socialLinks: { instagram: 'https://evil.com/a' } }).success,
    false,
  );
  assert.equal(
    UpdateStoreSchema.safeParse({ openingHours: [HOUR('mon', '18:00', '09:00')] }).success,
    false,
  );
});
