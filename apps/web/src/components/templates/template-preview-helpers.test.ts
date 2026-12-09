import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { StoreTheme } from '@easyshop/shared';
import {
  PREVIEW_DESKTOP_WIDTH,
  PREVIEW_MOBILE_WIDTH,
  RADIUS_CLASS,
  buildFontsHref,
  computeScale,
  previewImageUrl,
  radiusClassFor,
  scaledHeight,
} from './template-preview-helpers';

test('buildFontsHref dedupes, URL-encodes and matches the storefront loader shape', () => {
  const href = buildFontsHref(['Playfair Display', 'DM Sans', 'Playfair Display', '']);
  assert.equal(
    href,
    'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&family=DM+Sans:wght@400;500;600;700&display=swap'
  );
  assert.equal(buildFontsHref([]), '');
  assert.equal(buildFontsHref([undefined, null, '  ']), '');
});

test('computeScale only shrinks, never upscales, and guards bad input', () => {
  assert.equal(computeScale(640, PREVIEW_DESKTOP_WIDTH), 0.5);
  assert.equal(computeScale(1600, PREVIEW_DESKTOP_WIDTH), 1);
  assert.equal(computeScale(390, PREVIEW_MOBILE_WIDTH), 1);
  assert.equal(computeScale(0, PREVIEW_DESKTOP_WIDTH), 1);
  assert.equal(computeScale(-5, PREVIEW_DESKTOP_WIDTH), 1);
  assert.equal(computeScale(400, 0), 1);
});

test('scaledHeight reserves exactly the visible scaled space', () => {
  assert.equal(scaledHeight(640, PREVIEW_DESKTOP_WIDTH, 2000), 1000);
  assert.equal(scaledHeight(1600, PREVIEW_DESKTOP_WIDTH, 2000), 2000);
  assert.equal(scaledHeight(640, PREVIEW_DESKTOP_WIDTH, 0), 0);
});

test('radiusClassFor mirrors StorefrontRenderer RADIUS_CLASS for every theme radius', () => {
  assert.equal(radiusClassFor({ radius: 'none' }), 'rounded-none');
  assert.equal(radiusClassFor({ radius: 'sm' }), 'rounded-md');
  assert.equal(radiusClassFor({ radius: 'md' }), 'rounded-xl');
  assert.equal(radiusClassFor({ radius: 'lg' }), 'rounded-2xl');
  assert.equal(radiusClassFor({ radius: 'full' }), 'rounded-3xl');
  assert.equal(radiusClassFor({ radius: 'unknown-value' as unknown as StoreTheme['radius'] }), 'rounded-xl');
  assert.equal(radiusClassFor(undefined), 'rounded-xl');
  // every entry maps to a rounded-* utility
  for (const value of Object.values(RADIUS_CLASS)) {
    assert.match(value, /^rounded-/);
  }
});

test('previewImageUrl downscales Unsplash variants and leaves other hosts untouched', () => {
  const hero =
    'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?auto=format&fit=crop&w=1400&q=80';
  const small = previewImageUrl(hero, 640);
  assert.match(small, /w=640/);
  assert.match(small, /q=60/);
  assert.ok(!small.includes('w=1400'));
  assert.equal(previewImageUrl('https://cdn.example.com/img.png?w=999', 640), 'https://cdn.example.com/img.png?w=999');
  assert.equal(previewImageUrl('https://images.unsplash.com/photo-1', 640), 'https://images.unsplash.com/photo-1?w=640');
  assert.equal(previewImageUrl(undefined, 640), '');
});
