/**
 * CDN thumbnail variants for card-sized imagery.
 *
 * Marketplace card images are Unsplash URLs that ship with renderer-size
 * params (e.g. w=1200) while the UI renders them at ~300 CSS px. Under
 * throttled networks that made cards download 5-10x more pixels than they
 * paint (baseline: / = 1.6 MB of images, LCP 13.8s on Fast 3G, 2026-12-06).
 *
 * Only images.unsplash.com is rewritten (parameter-driven resize, same CDN,
 * zero server changes). Supabase Storage and other hosts pass through
 * unchanged — no server-side resize exists for them.
 */

/** The only CDN host whose URLs this repo rewrites (parameter-driven resize). */
export const UNSPLASH_HOST = 'images.unsplash.com';

export function thumbnailUrl(url: string | null | undefined, width = 640): string {
  if (!url) return '';
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (parsed.hostname !== UNSPLASH_HOST) return url;

  parsed.searchParams.set('w', String(width));
  parsed.searchParams.set('auto', 'format');
  parsed.searchParams.set('fit', 'crop');
  if (!parsed.searchParams.get('q')) parsed.searchParams.set('q', '70');
  return parsed.toString();
}
