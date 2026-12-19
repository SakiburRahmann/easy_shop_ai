/**
 * Canonical social/UGC wall parser (OWNER-TEMPLATE-FEATURES residual — the
 * deeper social/UGC rail slice, GLM_3). One parse implementation for BOTH
 * renderers — the caps and the honesty rules live here, not duplicated per
 * renderer. Lives in its own module because the sanitizer module already
 * imports from ast.ts and a back-import would create a cycle.
 *
 * The `posts` prop is seller-authored pipe-delimited text, one post per line:
 *   image URL | caption | credit | link
 * Only the image URL is required; caption, credit and link are optional and
 * positional. The `links` prop is the seller's real social profiles, one per
 * line: label | https URL.
 *
 * Honesty rules the parser enforces (the renderer prints ONLY parsed output,
 * so a storefront can never render fabricated content):
 *  - an item without a sanitizer-valid image URL is DROPPED, never invented;
 *  - caption/credit/label go through sanitizeText with tight caps;
 *  - profile/post links must be absolute https:// URLs (external social
 *    destinations) — anything else is dropped, so no dead in-page anchors and
 *    no javascript: vectors reach the DOM.
 * Caps keep a hostile or pasted-huge payload from blowing up the storefront:
 * 12 posts x 120-char captions x 40-char credits, 6 profile links x 24-char
 * labels.
 */
import { sanitizeImageUrl, sanitizeText, sanitizeUrl } from './sanitize.js';

export const SOCIAL_WALL_MAX_POSTS = 12;
export const SOCIAL_WALL_MAX_CAPTION_CHARS = 120;
export const SOCIAL_WALL_MAX_CREDIT_CHARS = 40;
export const SOCIAL_WALL_MAX_LINKS = 6;
export const SOCIAL_WALL_MAX_LINK_LABEL_CHARS = 24;

export interface SocialWallPost {
  image: string;
  caption: string;
  credit: string;
  href?: string;
}

export interface SocialWallLink {
  label: string;
  href: string;
}

/** Absolute external https destination only — no in-page anchors, no scheme
 * tricks. sanitizeUrl already rejects protocol-relative and control chars;
 * this adds the https requirement for social destinations. */
function sanitizeExternalHttpsUrl(value: unknown): string | undefined {
  const url = sanitizeUrl(value);
  if (!url || !url.startsWith('https://')) return undefined;
  return url;
}

function parsePostLine(line: string): SocialWallPost | null {
  const parts = line.split('|');
  const image = sanitizeImageUrl(parts[0]);
  if (!image) return null;
  const caption = sanitizeText(parts[1] ?? '', SOCIAL_WALL_MAX_CAPTION_CHARS);
  const credit = sanitizeText(parts[2] ?? '', SOCIAL_WALL_MAX_CREDIT_CHARS);
  const href = sanitizeExternalHttpsUrl(parts[3] ?? '');
  const post: SocialWallPost = { image, caption, credit };
  if (href) post.href = href;
  return post;
}

function parseLinkLine(line: string): SocialWallLink | null {
  const parts = line.split('|');
  const label = sanitizeText(parts[0] ?? '', SOCIAL_WALL_MAX_LINK_LABEL_CHARS);
  const href = sanitizeExternalHttpsUrl(parts[1] ?? '');
  if (!label || !href) return null;
  return { label, href };
}

function parseLines(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

export function parseSocialWallPosts(raw: unknown): SocialWallPost[] {
  return parseLines(raw)
    .slice(0, SOCIAL_WALL_MAX_POSTS)
    .map(parsePostLine)
    .filter((post): post is SocialWallPost => post !== null);
}

export function parseSocialWallLinks(raw: unknown): SocialWallLink[] {
  return parseLines(raw)
    .slice(0, SOCIAL_WALL_MAX_LINKS)
    .map(parseLinkLine)
    .filter((link): link is SocialWallLink => link !== null);
}
