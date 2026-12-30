/**
 * Video-showcase section resolution contract — native mirror of the web
 * renderer's URL ladder (StorefrontRenderer.tsx `case 'video_showcase'`
 * delegating to toVideoEmbedUrl in ElementBlocksRenderer.tsx). The ladder is
 * byte-identical: a direct YouTube-nocookie embed URL, a direct Vimeo player
 * URL, then the loose YouTube / youtu.be form, then the loose Vimeo form,
 * otherwise unresolved. Web embeds the resolved URL in an inline frame; the
 * app has no in-process player, so the storefront opens the resolved
 * canonical watch URL in the in-app browser instead. Unresolved input never
 * fabricates a player — it renders web's exact fallback affordance.
 */

export type VideoShowcaseKind = 'youtube' | 'vimeo';

export interface ResolvedVideoShowcase {
  kind: VideoShowcaseKind;
  /** Canonical watch URL opened by the in-app browser. */
  watchUrl: string;
  /** Web-parity embed URL, kept so a future in-app embed surface can reuse it. */
  embedUrl: string;
}

/** Web-parity copy for the no-link fallback (ElementBlocksRenderer hint text). */
export const VIDEO_SHOWCASE_FALLBACK_HINT = 'Set a YouTube or Vimeo link in the inspector.';

/** Web-parity default heading for the film section (StorefrontRenderer). */
export const VIDEO_SHOWCASE_DEFAULT_TITLE = 'Film & Showcase';

/** Web-parity frame geometry: the film card keeps the wide cinema ratio. */
export const VIDEO_SHOWCASE_ASPECT = 16 / 9;

const DIRECT_YT = /^https:\/\/www\.youtube-nocookie\.com\/embed\/([A-Za-z0-9_-]{6,64})(?:\?.*)?$/;
const DIRECT_VIMEO = /^https:\/\/player\.vimeo\.com\/video\/(\d{1,16})(?:\?.*)?$/;
const LOOSE_YT = /(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,64})/;
const LOOSE_VIMEO = /vimeo\.com\/(?:video\/)?(\d{1,16})/;

function youtube(id: string): ResolvedVideoShowcase {
  return {
    kind: 'youtube',
    watchUrl: `https://www.youtube.com/watch?v=${id}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
  };
}

function vimeo(id: string): ResolvedVideoShowcase {
  return {
    kind: 'vimeo',
    watchUrl: `https://vimeo.com/${id}`,
    embedUrl: `https://player.vimeo.com/video/${id}`,
  };
}

/**
 * Resolve a seller-authored video URL through web's exact ladder. Unknown,
 * non-string or unmatched input returns null (the fallback state), never a
 * guessed URL.
 */
export function resolveVideoShowcase(rawUrl: unknown): ResolvedVideoShowcase | null {
  const clean = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!clean) return null;
  const directYt = clean.match(DIRECT_YT);
  if (directYt) return youtube(directYt[1] ?? '');
  const directVimeo = clean.match(DIRECT_VIMEO);
  if (directVimeo) return vimeo(directVimeo[1] ?? '');
  const ytMatch = clean.match(LOOSE_YT);
  if (ytMatch) return youtube(ytMatch[1] ?? '');
  const vimeoMatch = clean.match(LOOSE_VIMEO);
  if (vimeoMatch) return vimeo(vimeoMatch[1] ?? '');
  return null;
}
