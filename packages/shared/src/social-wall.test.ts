import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PageBuilderASTSchema,
  SectionTypeSchema,
  SOCIAL_WALL_MAX_LINKS,
  SOCIAL_WALL_MAX_LINK_LABEL_CHARS,
  SOCIAL_WALL_MAX_POSTS,
  parseSocialWallLinks,
  parseSocialWallPosts,
} from './index.js';

const GOOD_IMAGE =
  'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=800&q=80';

describe('social_wall section type (OWNER-TEMPLATE-FEATURES residual — GLM_3)', () => {
  it('accepts the 18th section type social_wall', () => {
    const types = SectionTypeSchema.options;
    assert.ok(types.includes('social_wall'));
    const section = {
      id: 'sec-ugc-gallery',
      type: 'social_wall',
      variant: 'mosaic',
      visible: true,
      props: { title: 'From the Community', posts: '' },
    };
    const parsed = PageBuilderASTSchema.shape.pages.element.shape.sections.element.safeParse(
      section
    );
    assert.equal(parsed.success, true);
  });

  it('parseSocialWallPosts parses seller-authored pipe lines and keeps optional fields positional', () => {
    const raw = [
      `${GOOD_IMAGE}|Seasonal edit|`,
      `${GOOD_IMAGE}|Shelf styling|@studio.main|https://example.com/post`,
      `${GOOD_IMAGE}`,
    ].join('\n');
    const posts = parseSocialWallPosts(raw);
    assert.equal(posts.length, 3);
    assert.equal(posts[0]!.caption, 'Seasonal edit');
    assert.equal(posts[0]!.credit, '');
    assert.equal(posts[0]!.href, undefined);
    assert.equal(posts[1]!.credit, '@studio.main');
    assert.equal(posts[1]!.href, 'https://example.com/post');
    assert.equal(posts[2]!.caption, '');
  });

  it('drops posts without a sanitizer-valid image and never invents one', () => {
    const raw = [
      'notaurl|bad|',
      'javascript:alert(1)|evil|',
      'data:text/html,evil|evil|',
      '//cdn.evil.example/pic.jpg|protocol relative|',
      `${GOOD_IMAGE}|kept`,
    ].join('\n');
    const posts = parseSocialWallPosts(raw);
    assert.equal(posts.length, 1);
    assert.equal(posts[0]!.image, GOOD_IMAGE);
    assert.deepEqual(parseSocialWallPosts(undefined), []);
    assert.deepEqual(parseSocialWallPosts(null), []);
    assert.deepEqual(parseSocialWallPosts(42), []);
    assert.deepEqual(parseSocialWallPosts(''), []);
    assert.deepEqual(parseSocialWallPosts('   \n  '), []);
  });

  it('strips markup from caption/credit through sanitizeText and caps lengths', () => {
    const raw = `${GOOD_IMAGE}|<script>alert(1)</script>Caption|${'x'.repeat(200)}`;
    const posts = parseSocialWallPosts(raw);
    assert.equal(posts.length, 1);
    assert.ok(!posts[0]!.caption.includes('<'));
    assert.ok(!posts[0]!.caption.includes('script'));
    assert.equal(posts[0]!.credit.length, 40);
  });

  it('caps the wall at 12 posts and links at 6', () => {
    const manyPosts = Array.from({ length: 20 }, () => `${GOOD_IMAGE}|p`).join('\n');
    assert.equal(parseSocialWallPosts(manyPosts).length, SOCIAL_WALL_MAX_POSTS);
    const manyLinks = Array.from(
      { length: 10 },
      (_, i) => `Net${i}|https://example.com/${i}`
    ).join('\n');
    assert.equal(parseSocialWallLinks(manyLinks).length, SOCIAL_WALL_MAX_LINKS);
  });

  it('parseSocialWallLinks keeps only https profiles with non-empty labels', () => {
    const raw = [
      'Instagram|https://instagram.com/myshop',
      'TikTok|http://insecure.example/t',
      'NoHref|notaurl',
      '|https://instagram.com/x',
      ' javascript:alert(1) |https://ok.example'.replace(' javascript:alert(1) ', 'Ok'),
    ].join('\n');
    const links = parseSocialWallLinks(raw);
    assert.equal(links.length, 2);
    assert.deepEqual(links[0], { label: 'Instagram', href: 'https://instagram.com/myshop' });
    const capped = parseSocialWallLinks(`L|https://example.com\n${'z'.repeat(60)}|https://example.com`);
    assert.equal(capped[0]!.label, 'L');
    assert.equal(capped[1]!.label.length, SOCIAL_WALL_MAX_LINK_LABEL_CHARS);
  });
});
