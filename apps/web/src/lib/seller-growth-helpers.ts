import { sanitizeImageUrl, type ChatConversationDTO, type ChatMessageDTO, type SocialLink, type StoreDTO } from '@easyshop/shared';
import type {
  AnalyticsPayload,
  SellerNotificationDTO,
  StoreContentDTO,
} from './studio-api';
import type { AgencyTemplate } from './templates';

/**
 * Stage 1 gate for seller-entered image URLs that want to reach the SEO
 * module's live OpenGraph preview. The write path is already bounded by
 * `UpdateStoreSchema` (`SafeUrlSchema`), but the pre-submit render reads raw
 * state. This runs the value through the ARCH-02 canonical image sanitizer
 * (`packages/shared/src/sanitize.ts`, PR #435) and returns '' for anything
 * the gate refuses — the caller then renders the preview's existing
 * empty-state fallback without attempting a fetch. Stage 2 in the component
 * renders only the fetched response's blob object URL, so the DOM sink never
 * sees the raw typed string (CODEQL-REMAINING #2, js/xss-through-dom).
 */
export function ogPreviewSrc(raw: string): string {
  return sanitizeImageUrl(raw) ?? '';
}

export interface SeoCheckItem {
  id: 'title' | 'description' | 'og-image' | 'slug';
  label: string;
  passed: boolean;
  hint: string;
}

export interface SeoReadinessResult {
  score: number;
  grade: 'Needs work' | 'Good' | 'Strong';
  checks: SeoCheckItem[];
}

export function computeSeoReadinessScore(input: {
  seoTitle: string;
  seoDescription: string;
  ogImageUrl: string;
  storeSlug: string;
}): SeoReadinessResult {
  const titleLen = input.seoTitle.trim().length;
  const descLen = input.seoDescription.trim().length;
  const hasOg = /^https?:\/\/.+/i.test(input.ogImageUrl.trim()) || input.ogImageUrl.trim().startsWith('/');
  const cleanSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.storeSlug.trim());

  const checks: SeoCheckItem[] = [
    {
      id: 'title',
      label: 'SEO title length (25–65 chars)',
      passed: titleLen >= 25 && titleLen <= 65,
      hint: titleLen < 25 ? `Add ${25 - titleLen}+ chars for richer search snippets.` : titleLen > 65 ? 'Trim below 65 chars to avoid SERP truncation.' : `${titleLen} chars — ideal length.`,
    },
    {
      id: 'description',
      label: 'Meta description (70–160 chars)',
      passed: descLen >= 70 && descLen <= 160,
      hint: descLen < 70 ? `Add ${70 - descLen}+ chars describing what you sell.` : descLen > 160 ? 'Keep under 160 chars so social cards stay crisp.' : `${descLen} chars — well-balanced.`,
    },
    {
      id: 'og-image',
      label: 'Social share image (OG 1.91:1)',
      passed: hasOg,
      hint: hasOg ? 'Ready for OpenGraph and link previews.' : 'Add a cover or OG image URL for rich link cards.',
    },
    {
      id: 'slug',
      label: 'Clean URL handle',
      passed: cleanSlug,
      hint: cleanSlug ? `/store/${input.storeSlug.trim()}` : 'Use lowercase letters, numbers, and hyphens.',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);
  const grade: SeoReadinessResult['grade'] =
    score >= 75 ? 'Strong' : score >= 50 ? 'Good' : 'Needs work';

  return { score, grade, checks };
}

export type ChatFilterMode = 'all' | 'escalated' | 'human' | 'ai';

export interface ChatThreadItem {
  conversation: ChatConversationDTO;
  messages: ChatMessageDTO[];
}

export function countChatsByMode(chats: ChatThreadItem[]): Record<ChatFilterMode, number> {
  const counts: Record<ChatFilterMode, number> = {
    all: chats.length,
    escalated: 0,
    human: 0,
    ai: 0,
  };
  for (const item of chats) {
    if (item.conversation.mode === 'escalated') counts.escalated += 1;
    else if (item.conversation.mode === 'human') counts.human += 1;
    else counts.ai += 1;
  }
  return counts;
}

export function filterSellerChats(
  chats: ChatThreadItem[],
  modeFilter: ChatFilterMode,
  query: string
): ChatThreadItem[] {
  const q = query.trim().toLowerCase();
  return chats.filter((thread) => {
    if (modeFilter !== 'all' && thread.conversation.mode !== modeFilter) {
      return false;
    }
    if (!q) return true;
    const customerMatch =
      (thread.conversation.customerName ?? '').toLowerCase().includes(q) ||
      (thread.conversation.storeName ?? '').toLowerCase().includes(q) ||
      (thread.conversation.storeSlug ?? '').toLowerCase().includes(q) ||
      (thread.conversation.escalatedReason ?? '').toLowerCase().includes(q);
    if (customerMatch) return true;
    return thread.messages.some((m) => m.content.toLowerCase().includes(q));
  });
}

export type ContentKindFilter = 'all' | StoreContentDTO['kind'];

export function filterSellerContents(
  contents: StoreContentDTO[],
  kindFilter: ContentKindFilter,
  query: string
): StoreContentDTO[] {
  const q = query.trim().toLowerCase();
  return contents.filter((item) => {
    if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.body.toLowerCase().includes(q) ||
      item.kind.toLowerCase().includes(q)
    );
  });
}

export type NotificationFilterTab = 'all' | 'unread' | 'escalations' | 'commerce';

export function filterNotificationsByTab(
  notifications: SellerNotificationDTO[],
  tab: NotificationFilterTab
): SellerNotificationDTO[] {
  return notifications.filter((n) => {
    if (tab === 'unread') return !n.isRead;
    if (tab === 'escalations') return n.kind.includes('chat') || n.kind.includes('escalation');
    if (tab === 'commerce') {
      return n.kind.includes('order') || n.kind.includes('return') || n.kind.includes('lead');
    }
    return true;
  });
}

export interface AnalyticsSummary {
  averageOrderValueCents: number;
  peakPoint: { date: string; revenueCents: number; orders: number } | null;
  visibleSeries: Array<{ date: string; revenueCents: number; orders: number }>;
  windowRevenueCents: number;
  windowOrdersCount: number;
}

export function computeAnalyticsSummary(
  analytics: AnalyticsPayload,
  windowPoints: 7 | 14 | 30 = 30
): AnalyticsSummary {
  const series = analytics.timeseries ?? [];
  const visibleSeries = windowPoints >= series.length ? series : series.slice(-windowPoints);
  const windowRevenueCents =
    visibleSeries.length > 0
      ? visibleSeries.reduce((acc, p) => acc + Math.max(0, p.revenueCents), 0)
      : Math.max(0, analytics.revenueCents30d);
  const windowOrdersCount =
    visibleSeries.length > 0
      ? visibleSeries.reduce((acc, p) => acc + Math.max(0, p.orders), 0)
      : Math.max(0, analytics.ordersCount30d);

  const totalRev = Math.max(0, analytics.revenueCents30d);
  const totalOrders = Math.max(0, analytics.ordersCount30d);
  const averageOrderValueCents =
    totalOrders > 0 ? Math.round(totalRev / totalOrders) : windowOrdersCount > 0 ? Math.round(windowRevenueCents / windowOrdersCount) : 0;

  let peakPoint: { date: string; revenueCents: number; orders: number } | null = null;
  for (const pt of visibleSeries) {
    if (!peakPoint || pt.revenueCents > peakPoint.revenueCents) {
      peakPoint = pt;
    }
  }

  return {
    averageOrderValueCents,
    peakPoint,
    visibleSeries,
    windowRevenueCents,
    windowOrdersCount,
  };
}

export interface ChatMetricsDTO {
  totalConversations: number;
  aiHandled: number;
  humanOrEscalated: number;
}

/**
 * AI deflection share of chat conversations, 0-100 (integer). Zero
 * conversations means zero deflection, never a fake percentage.
 */
export function computeChatDeflectionPct(metrics: ChatMetricsDTO): number {
  const total = Math.max(0, Math.round(Number(metrics?.totalConversations ?? 0)));
  if (total === 0) return 0;
  const aiHandled = Math.max(0, Math.min(total, Math.round(Number(metrics?.aiHandled ?? 0))));
  return Math.round((aiHandled / total) * 100);
}

export function filterAgencyTemplates(
  templates: AgencyTemplate[],
  categoryId: string,
  query: string
): AgencyTemplate[] {
  const q = query.trim().toLowerCase();
  return templates.filter((tpl) => {
    if (categoryId && categoryId !== 'all' && tpl.categoryId !== categoryId) {
      return false;
    }
    if (!q) return true;
    return (
      tpl.name.toLowerCase().includes(q) ||
      tpl.badge.toLowerCase().includes(q) ||
      tpl.description.toLowerCase().includes(q) ||
      tpl.categoryId.toLowerCase().includes(q)
    );
  });
}

export function buildStorefrontShareLink(origin: string, slug: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const cleanSlug = slug.replace(/^\/+/, '');
  return `${cleanOrigin}/store/${cleanSlug}`;
}

export function computeProductSharePct(productRevenueCents: number, totalTopRevenueCents: number): number {
  if (!Number.isFinite(productRevenueCents) || !Number.isFinite(totalTopRevenueCents) || productRevenueCents <= 0 || totalTopRevenueCents <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(6, Math.round((productRevenueCents / totalTopRevenueCents) * 100)));
}

export function getStoreInitials(store: Pick<StoreDTO, 'name'>): string {
  const words = store.name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'ES';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0]}${words[1]![0]}`.toUpperCase();
}

// ============================================================================
// BUSINESS INFO (owner directive 2026-12-20 09:28Z slice) — the settings-UI
// <-> UpdateStoreSchema payload bridge for the storefront footer block.
// Mirrors the WhatsApp/Messenger client-side validation discipline: malformed
// input stops HERE with a readable error instead of a 400 from the API, and
// empty input clears the field (null) so the footer block disappears with it.
// ============================================================================

export interface HoursRowUi {
  day: number;
  closed: boolean;
  open: string;
  close: string;
}

export const BUSINESS_INFO_PLATFORMS = [
  { platform: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/yourstore' },
  { platform: 'facebook', label: 'Facebook', placeholder: 'https://facebook.com/yourstore' },
  { platform: 'x', label: 'X (Twitter)', placeholder: 'https://x.com/yourstore' },
  { platform: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@yourstore' },
  { platform: 'linkedin', label: 'LinkedIn', placeholder: 'https://linkedin.com/company/yourstore' },
] as const;

/** The full 7-day week in day order (0 = Sunday, the schema's convention) —
 * configured rows fill their slot, everything else starts closed/blank so the
 * editor can never emit a duplicate day and never invents a time. */
export function buildHoursRowsUi(rows: { day: number; closed?: boolean; open?: string | null; close?: string | null }[] | null | undefined): HoursRowUi[] {
  const ui: HoursRowUi[] = Array.from({ length: 7 }, (_, day) => ({ day, closed: true, open: '', close: '' }));
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (!row || !Number.isInteger(row.day) || row.day < 0 || row.day > 6) continue;
      ui[row.day] = {
        day: row.day,
        closed: Boolean(row.closed),
        open: typeof row.open === 'string' ? row.open : '',
        close: typeof row.close === 'string' ? row.close : '',
      };
    }
  }
  return ui;
}

export function buildSocialLinksUi(links: { platform: string; url: string }[] | null | undefined): Record<string, string> {
  const ui: Record<string, string> = {};
  if (Array.isArray(links)) {
    for (const link of links) {
      if (link && typeof link.platform === 'string' && typeof link.url === 'string') ui[link.platform] = link.url;
    }
  }
  return ui;
}

const HHMM_RE_UI = /^([01]\d|2[0-3]):[0-5]\d$/;
const E164_RE_UI = /^\+[1-9]\d{6,14}$/;

/** Client-side mirror of UpdateStoreSchema's business-info refinements.
 * Returns the first violation as a readable message, or null when clean. */
export function validateBusinessInfo(input: {
  addressText: string;
  phone: string;
  hoursRows: HoursRowUi[];
  socialLinks: Record<string, string>;
  /** Map coordinates as raw input strings (empty = unset, migration 2024). */
  addressLat?: string;
  addressLng?: string;
}): string | null {
  if (input.addressText.trim().length > 280) {
    return 'Address must be 280 characters or fewer.';
  }
  // Map coordinates: both-or-neither + WGS-84 bounds — the storefront embed
  // renders only for a full pin, so a lone coordinate is a typo, not data.
  const latRaw = (input.addressLat ?? '').trim();
  const lngRaw = (input.addressLng ?? '').trim();
  const latSet = latRaw.length > 0;
  const lngSet = lngRaw.length > 0;
  if (latSet !== lngSet) {
    return 'Set BOTH map coordinates (or leave both empty) — a map needs a full pin.';
  }
  if (latSet) {
    const lat = Number(latRaw);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      return 'Map latitude must be a number between -90 and 90 (right-click the spot in Google Maps and copy the first coordinate).';
    }
  }
  if (lngSet) {
    const lng = Number(lngRaw);
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      return 'Map longitude must be a number between -180 and 180 (right-click the spot in Google Maps and copy the second coordinate).';
    }
  }
  const phone = input.phone.trim();
  if (phone && !E164_RE_UI.test(phone)) {
    return 'Phone must be E.164: leading +, country code, 7-15 digits (e.g. +8801712345678).';
  }
  for (const row of input.hoursRows) {
    if (row.closed) continue;
    if (!HHMM_RE_UI.test(row.open) || !HHMM_RE_UI.test(row.close)) {
      return `${DAY_NAMES_UI[row.day]} needs zero-padded 24h times (e.g. 09:00 and 17:30), or mark the day closed.`;
    }
    if (row.close <= row.open) {
      return `${DAY_NAMES_UI[row.day]}: close time must be after open time (no overnight spans).`;
    }
  }
  for (const { platform } of BUSINESS_INFO_PLATFORMS) {
    const url = (input.socialLinks[platform] ?? '').trim();
    if (url && !/^https:\/\/.{1,2000}$/.test(url)) {
      return `${labelForPlatform(platform)} link must be an absolute https:// URL.`;
    }
  }
  return null;
}

const DAY_NAMES_UI = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

function labelForPlatform(platform: string): string {
  return BUSINESS_INFO_PLATFORMS.find((p) => p.platform === platform)?.label ?? platform;
}

export interface BusinessInfoPayload {
  addressText: string | null;
  phone: string | null;
  openingHours: { day: number; closed: boolean; open?: string | null; close?: string | null }[] | null;
  socialLinks: SocialLink[] | null;
  /** Map pin (migration 2024): null unless BOTH coordinates parse in bounds. */
  addressLat: number | null;
  addressLng: number | null;
}

/** Deterministic UI -> PATCH payload shape. All-default (nothing open, no
 * text, no links) sends nulls — the storefront block stays absent instead of
 * rendering a fabricated all-closed week. A week with at least one open day
 * sends all 7 rows (mixed open/closed), so the block shows exactly what the
 * seller set. */
export function buildBusinessInfoPayload(input: {
  addressText: string;
  phone: string;
  hoursRows: HoursRowUi[];
  socialLinks: Record<string, string>;
  addressLat?: string;
  addressLng?: string;
}): BusinessInfoPayload {
  const addressText = input.addressText.trim() || null;
  const phone = input.phone.trim() || null;
  // Both-or-neither (validateBusinessInfo enforces the same rule): a pair of
  // finite in-bounds numbers becomes the pin; anything else stays null —
  // the embed and the JSON-LD geo node only render for a full pin.
  const latRaw = (input.addressLat ?? '').trim();
  const lngRaw = (input.addressLng ?? '').trim();
  let addressLat: number | null = null;
  let addressLng: number | null = null;
  if (latRaw && lngRaw) {
    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      addressLat = lat;
      addressLng = lng;
    }
  }
  const anyOpen = input.hoursRows.some((row) => !row.closed);
  const openingHours = anyOpen
    ? input.hoursRows.map((row) =>
        row.closed
          ? { day: row.day, closed: true }
          : { day: row.day, closed: false, open: row.open, close: row.close }
      )
    : null;
  const socialLinks = BUSINESS_INFO_PLATFORMS.map(({ platform }) => ({ platform, url: (input.socialLinks[platform] ?? '').trim() }))
    .filter((link) => link.url.length > 0);
  return { addressText, phone, openingHours, socialLinks: socialLinks.length ? socialLinks : null, addressLat, addressLng };
}
