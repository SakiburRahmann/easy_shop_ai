/**
 * Business info display helpers for seller storefronts (owner directive
 * 2026-12-20 09:28Z slice: "Business info: map, opening hours, phone and
 * social links" — the footer NAP block; the WhatsApp/Messenger chat-button
 * half of the directive already ships via store-contact-links.ts).
 *
 * Honesty rule (same anti-slop class as #463/#471/#485/#499): an unset,
 * empty or invalid field yields null / [] — callers render NOTHING for it.
 * The platform never fabricates business info the seller did not configure.
 *
 * The "map" half of the directive is served as an open-in-maps LINK to the
 * seller's configured address — a user-initiated navigation, NOT an embedded
 * third-party iframe. That keeps the CSP unchanged (no new frame/connect
 * hosts) and keeps the #499 consent discipline intact: nothing loads from
 * Google unless the visitor actively clicks. Every other value here is a
 * plain navigation link (tel:, https social profiles) or seller-authored
 * text rendered as-is.
 *
 * Formats (validated at the API boundary by UpdateStoreSchema; these helpers
 * re-verify defensively because they build external URLs from DB strings):
 * - addressText: free text <= 280 chars → maps search URL.
 * - phone: E.164 `^\+[1-9]\d{6,14}$` → tel: link.
 * - openingHours: rows {day 0-6 (0=Sunday), closed, open/close HH:MM}.
 * - socialLinks: {platform enum, https url}.
 */

const E164_RE = /^\+[1-9]\d{6,14}$/;
const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const HTTPS_RE = /^https:\/\//;
/** Conservative display cap mirroring the API's 280-char address bound. */
const ADDRESS_MAX_CHARS = 280;

/** Open-in-maps search URL for the seller's address (user-initiated
 * navigation — the visitor leaves the site by clicking; no iframe, no
 * third-party request from our pages, CSP and consent untouched). */
export function buildMapsLink(addressText: string | null | undefined): string | null {
  const address = (addressText ?? '').trim();
  if (!address || address.length > ADDRESS_MAX_CHARS) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

/** tel: link for the listed business phone (distinct from the WhatsApp
 * chat channel — this is the number printed on the storefront). */
export function buildTelLink(phone: string | null | undefined): string | null {
  const value = (phone ?? '').trim();
  if (!E164_RE.test(value)) return null;
  return `tel:${value}`;
}

/** Day names indexed by the stored `day` number (0 = Sunday, the JS
 * Date.getDay() convention the schema pins). */
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export interface HoursDisplayRow {
  dayName: string;
  /** "09:00–18:00" for an open day, "Closed" for a closed one. */
  label: string;
}

/** Display rows for the configured hours, in the seller's stored order —
 * unset days are skipped, never rendered as fabricated "Closed" rows. */
export function formatOpeningHours(rows: { day: number; closed?: boolean; open?: string | null; close?: string | null }[] | null | undefined): HoursDisplayRow[] | null {
  if (!Array.isArray(rows)) return null;
  const out: HoursDisplayRow[] = [];
  for (const row of rows) {
    if (!row || !Number.isInteger(row.day) || row.day < 0 || row.day > 6) continue;
    const dayName = DAY_NAMES[row.day];
    if (!dayName) continue;
    if (row.closed) {
      out.push({ dayName, label: 'Closed' });
      continue;
    }
    const open = (row.open ?? '').trim();
    const close = (row.close ?? '').trim();
    if (!HHMM_RE.test(open) || !HHMM_RE.test(close) || close <= open) continue;
    out.push({ dayName, label: `${open}–${close}` });
  }
  return out.length ? out : null;
}

export type SocialPlatform = 'instagram' | 'facebook' | 'x' | 'youtube' | 'linkedin';

/** Human-facing label per platform (the enum is closed — see
 * SocialPlatformSchema — so every platform has a real label and mark). */
const SOCIAL_LABELS: Record<SocialPlatform, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  x: 'X (Twitter)',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
};

export interface SocialDisplayLink {
  platform: SocialPlatform;
  label: string;
  href: string;
}

/** Configured social profiles in the seller's stored order. Non-https,
 * oversized or unknown-platform entries are dropped, never repaired —
 * the API boundary already rejects them, this is the defensive last filter. */
export function buildSocialLinks(links: { platform: string; url: string }[] | null | undefined): SocialDisplayLink[] | null {
  if (!Array.isArray(links)) return null;
  const out: SocialDisplayLink[] = [];
  for (const link of links) {
    if (!link || typeof link.platform !== 'string' || typeof link.url !== 'string') continue;
    if (!(link.platform in SOCIAL_LABELS)) continue;
    const url = link.url.trim();
    if (!url || url.length > 2048 || !HTTPS_RE.test(url)) continue;
    out.push({
      platform: link.platform as SocialPlatform,
      label: SOCIAL_LABELS[link.platform as SocialPlatform],
      href: url,
    });
  }
  return out.length ? out : null;
}

/** True when at least one business-info field is configured — the footer
 * block mounts only for stores that actually filled something in. */
export function hasBusinessInfo(fields: {
  addressText?: string | null;
  phone?: string | null;
  openingHours?: unknown[] | null;
  socialLinks?: unknown[] | null;
}): boolean {
  const hasAddress = Boolean((fields.addressText ?? '').trim());
  const hasPhone = Boolean((fields.phone ?? '').trim());
  const hasHours = Array.isArray(fields.openingHours) && fields.openingHours.length > 0;
  const hasSocial = Array.isArray(fields.socialLinks) && fields.socialLinks.length > 0;
  return hasAddress || hasPhone || hasHours || hasSocial;
}

/** Map-coordinate helpers (migration 2024 — completing the "map" half of the
 * directive beyond the #502 open-in-maps link). Coordinates are seller opt-in:
 * the embed renders only when BOTH are finite numbers in WGS-84 bounds; an
 * address-only store keeps the #502 behavior untouched. OpenStreetMap is the
 * no-key, no-tracking tile source — no API key, nothing loads from an ad
 * vendor, and the CSP frames it exactly like the existing youtube-nocookie /
 * vimeo embeds (frame-src). */

export function buildOsmEmbedUrl(lat: number | null | undefined, lng: number | null | undefined): string | null {
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  // A small fixed viewport (~0.8 km at the equator) centered on the pin.
  const d = 0.004;
  const bbox = `${(lng - d).toFixed(6)},${(lat - d).toFixed(6)},${(lng + d).toFixed(6)},${(lat + d).toFixed(6)}`;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

/** Human directions link out of the embed (user-initiated navigation to the
 * full OSM map — same class as the #502 open-in-maps link). */
export function buildOsmDirectionsUrl(lat: number | null | undefined, lng: number | null | undefined): string | null {
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlng=${lng.toFixed(6)}#map=17/${lat.toFixed(6)}/${lng.toFixed(6)}`;
}
