/**
 * Store business-info helpers (owner directive 09:28Z, OWNER-BIZSITE-PARITY
 * slice 3: "Business info: map, opening hours, phone and social links").
 *
 * Pure functions — no React, no fetch — so the seller editor, the storefront
 * footer and the tests all share ONE implementation of every derived value:
 * the Maps link, the tel: link and the human hours summary. The stored shape
 * ({day: mon..sun, open: HH:MM, close: HH:MM} + platform->URL map) comes from
 * packages/shared OpeningHoursSchema / SocialLinksSchema.
 *
 * Anti-slop honesty rule: every function returns null / [] for unconfigured
 * data — the footer renders ONLY what the seller actually published.
 */
import { BUSINESS_DAY_KEYS } from '@easyshop/shared';

export interface OpeningHourRow {
  day: string;
  open: string;
  close: string;
}

export interface HoursGroup {
  /** "Mon" for a single day, "Mon–Fri" for a consecutive run, "Every day" for all 7. */
  label: string;
  hours: string;
}

export interface SocialLinkItem {
  platform: string;
  url: string;
  /** Human label for aria/text, e.g. "Instagram". */
  label: string;
}

const DAY_LABELS: Record<string, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
};

/** Render order for social platforms (major-platform first, brand-name labels). */
export const SOCIAL_PLATFORM_ORDER = [
  'instagram',
  'facebook',
  'tiktok',
  'x',
  'twitter',
  'youtube',
  'linkedin',
] as const;

const SOCIAL_LABELS: Record<string, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  x: 'X (Twitter)',
  twitter: 'Twitter',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
};

/**
 * Google Maps search URL for an address. The `api=1` universal search URL is
 * the officially documented format that works for every address without an
 * API key or a place id. Navigation-only (<a href> out of the app) — pinned
 * in csp-coverage IGNORED_HOSTS; never fetched, embedded or framed, so no
 * CSP directive is widened for it.
 */
export function buildGoogleMapsUrl(
  addressLine: string | null | undefined,
  city: string | null | undefined,
  country: string | null | undefined,
): string | null {
  const query = [addressLine, city, country]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(', ');
  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** Display address joining the configured parts ("line, city, country"). */
export function formatStoreAddress(
  addressLine: string | null | undefined,
  city: string | null | undefined,
  country: string | null | undefined,
): string | null {
  const parts = [addressLine, city, country]
    .map((p) => (p ?? '').trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  return parts.join(', ');
}

/** tel: href from an E.164 number (the + and digits are already URL-safe). */
export function buildTelHref(phone: string | null | undefined): string | null {
  const trimmed = (phone ?? '').trim();
  if (!/^\+[1-9]\d{6,14}$/.test(trimmed)) return null;
  return `tel:${trimmed}`;
}

/**
 * Group sorted opening-hour rows into human lines the way Google Business
 * Profile renders them: consecutive weekdays with identical hours collapse
 * into one "Mon–Fri 09:00–18:00" row; a full identical week collapses to
 * "Every day". Days without an entry are NOT listed (honest absence — a
 * missing day means closed, matching how GBP omits closed days from the
 * summary while still showing per-day detail). Input may arrive in any
 * order; output is Monday-first.
 */
export function formatOpeningHours(rows: OpeningHourRow[] | null | undefined): HoursGroup[] {
  if (!rows || rows.length === 0) return [];
  const byIndex = new Map<number, OpeningHourRow>();
  for (const row of rows) {
    const idx = BUSINESS_DAY_KEYS.indexOf(row.day as (typeof BUSINESS_DAY_KEYS)[number]);
    if (idx >= 0) byIndex.set(idx, row);
  }
  if (byIndex.size === 0) return [];

  const groups: HoursGroup[] = [];
  let i = 0;
  while (i < BUSINESS_DAY_KEYS.length) {
    const dayKey = BUSINESS_DAY_KEYS[i];
    const row = byIndex.get(i);
    if (!dayKey || !row) {
      i += 1;
      continue;
    }
    // Extend the run while consecutive days repeat the same hours.
    let end = i;
    while (end + 1 < BUSINESS_DAY_KEYS.length) {
      const next = byIndex.get(end + 1);
      if (!next || next.open !== row.open || next.close !== row.close) break;
      end += 1;
    }
    const endKey = BUSINESS_DAY_KEYS[end];
    if (!endKey) {
      i += 1;
      continue;
    }
    const hours = `${row.open}–${row.close}`;
    if (i === 0 && end === BUSINESS_DAY_KEYS.length - 1) {
      groups.push({ label: 'Every day', hours });
    } else if (end === i) {
      groups.push({ label: DAY_LABELS[dayKey] ?? row.day, hours });
    } else {
      groups.push({
        label: `${DAY_LABELS[dayKey] ?? dayKey}–${DAY_LABELS[endKey] ?? endKey}`,
        hours,
      });
    }
    i = end + 1;
  }
  return groups;
}

/** Configured social links in canonical order, skipping absent platforms. */
export function listConfiguredSocialLinks(
  links: Record<string, string | undefined> | null | undefined,
): SocialLinkItem[] {
  if (!links) return [];
  const items: SocialLinkItem[] = [];
  for (const platform of SOCIAL_PLATFORM_ORDER) {
    const url = links[platform];
    if (typeof url === 'string' && url.length > 0) {
      items.push({ platform, url, label: SOCIAL_LABELS[platform] ?? platform });
    }
  }
  return items;
}
