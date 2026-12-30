import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  VIDEO_SHOWCASE_ASPECT,
  VIDEO_SHOWCASE_DEFAULT_TITLE,
  VIDEO_SHOWCASE_FALLBACK_HINT,
  resolveVideoShowcase,
} from './video-showcase-logic';

test('direct youtube-nocookie embed resolves to web-parity embed + canonical watch URL', () => {
  const r = resolveVideoShowcase('https://www.youtube-nocookie.com/embed/aBcD_eFg?autoplay=1');
  assert.ok(r);
  assert.equal(r.kind, 'youtube');
  assert.equal(r.embedUrl, 'https://www.youtube-nocookie.com/embed/aBcD_eFg');
  assert.equal(r.watchUrl, 'https://www.youtube.com/watch?v=aBcD_eFg');
});

test('direct vimeo player URL resolves without the query string', () => {
  const r = resolveVideoShowcase('https://player.vimeo.com/video/123456789?h=abc');
  assert.ok(r);
  assert.equal(r.kind, 'vimeo');
  assert.equal(r.embedUrl, 'https://player.vimeo.com/video/123456789');
  assert.equal(r.watchUrl, 'https://vimeo.com/123456789');
});

test('loose youtube watch, embed and youtu.be forms all resolve to the same identity', () => {
  for (const url of [
    'https://www.youtube.com/watch?v=Kq4Mbr6fX2Y',
    'https://www.youtube.com/embed/Kq4Mbr6fX2Y',
    'https://youtu.be/Kq4Mbr6fX2Y',
  ]) {
    const r = resolveVideoShowcase(url);
    assert.ok(r, url);
    assert.equal(r.kind, 'youtube');
    assert.equal(r.embedUrl, 'https://www.youtube-nocookie.com/embed/Kq4Mbr6fX2Y');
    assert.equal(r.watchUrl, 'https://www.youtube.com/watch?v=Kq4Mbr6fX2Y');
  }
});

test('loose vimeo form resolves with and without the video/ prefix', () => {
  for (const url of ['https://vimeo.com/987654321', 'https://vimeo.com/video/987654321']) {
    const r = resolveVideoShowcase(url);
    assert.ok(r, url);
    assert.equal(r.kind, 'vimeo');
    assert.equal(r.embedUrl, 'https://player.vimeo.com/video/987654321');
    assert.equal(r.watchUrl, 'https://vimeo.com/987654321');
  }
});

test('whitespace-padded input resolves like web (trim before matching)', () => {
  const r = resolveVideoShowcase('  https://youtu.be/aBcD_eFg  ');
  assert.ok(r);
  assert.equal(r.embedUrl, 'https://www.youtube-nocookie.com/embed/aBcD_eFg');
});

test('unresolved, non-string and empty input return null — never a guessed URL', () => {
  assert.equal(resolveVideoShowcase('https://example.com/film.mp4'), null);
  assert.equal(resolveVideoShowcase('not a url'), null);
  assert.equal(resolveVideoShowcase('https://player.vimeo.com/video/'), null);
  assert.equal(resolveVideoShowcase(undefined), null);
  assert.equal(resolveVideoShowcase(42), null);
  assert.equal(resolveVideoShowcase(null), null);
  assert.equal(resolveVideoShowcase(''), null);
  assert.equal(resolveVideoShowcase('   '), null);
});

test('id length semantics mirror web: below-minimum rejects, unanchored scan truncates', () => {
  // 5-char YouTube id is under the 6-char floor — no match anywhere.
  assert.equal(resolveVideoShowcase('https://youtu.be/abcde'), null);
  // Exactly 64 chars resolves.
  const id64 = 'a'.repeat(64);
  const atMax = resolveVideoShowcase(`https://youtu.be/${id64}`);
  assert.ok(atMax);
  assert.equal(atMax.embedUrl.split('/embed/')[1]?.length, 64);
  // Web's loose patterns are unanchored: an over-long id resolves to its
  // first in-bounds window, byte-identically to the web renderer.
  const truncated = resolveVideoShowcase(`https://youtu.be/${id64}b`);
  assert.ok(truncated);
  assert.equal(truncated.embedUrl.split('/embed/')[1]?.length, 64);
  // Vimeo: 16 digits resolve, 17 resolve to the first 16 (web-parity).
  assert.ok(resolveVideoShowcase('https://vimeo.com/1234567890123456'));
  const vimeoTrunc = resolveVideoShowcase('https://vimeo.com/12345678901234567');
  assert.ok(vimeoTrunc);
  assert.equal(vimeoTrunc.embedUrl.split('/video/')[1], '1234567890123456');
});

test('web-parity constants are pinned byte-for-byte', () => {
  assert.equal(VIDEO_SHOWCASE_FALLBACK_HINT, 'Set a YouTube or Vimeo link in the inspector.');
  assert.equal(VIDEO_SHOWCASE_DEFAULT_TITLE, 'Film & Showcase');
  assert.equal(VIDEO_SHOWCASE_ASPECT, 16 / 9);
  assert.ok(Number.isFinite(VIDEO_SHOWCASE_ASPECT));
});
