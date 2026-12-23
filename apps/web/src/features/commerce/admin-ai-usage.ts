// Admin AI-usage dashboard data module (Charter §9.7–9.8 observability half,
// API: GET /admin/ai-usage — AI-04, shipped in PR #547). Read-only view over
// the same UTC-day ledger the AiSpendBreaker enforces: today's token total,
// the budget ladder (normal → economy → exhausted) and the per-surface split.
// No user-facing caps surface here (§9.8: invisible to shoppers/sellers).

// Relative import, matching the feature-module convention (admin-action-log
// et al.): CI runs tsx from the repo root, where the '@/…' tsconfig paths of
// apps/web do not resolve — the Next build is unaffected either way.
import { apiGet } from '../../lib/api-client';

/** The breaker ladder the API computes server-side (lib/ai/spend.ts). */
export type AISpendMode = 'normal' | 'economy' | 'exhausted';

export interface AdminAIUsage {
  /** UTC day key the ledger resets on (YYYY-MM-DD). */
  day: string;
  tokensUsed: number;
  /** Hard budget: at/above this the breaker is `exhausted` (AI-busy). */
  budget: number;
  /** Soft budget: at/above this the breaker downgrades to `economy`. */
  softBudget: number;
  breakerState: AISpendMode;
  /** True when the ledger backend is down and the API served a zero-spend view. */
  ledgerDegraded: boolean;
  /** Route-tag → tokens recorded today (platform-ai | store-chat | seller-ai | unattributed | …). */
  byRoute: Record<string, number>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Mirror of the API's aiSpendModeFor — used to validate/correct the mode. */
export function deriveBreakerState(used: number, softBudget: number, budget: number): AISpendMode {
  if (used >= budget) return 'exhausted';
  if (used >= softBudget) return 'economy';
  return 'normal';
}

/** Defensive decode of the /admin/ai-usage payload; junk becomes null, never a guess. */
export function normalizeAIUsage(raw: unknown): AdminAIUsage | null {
  if (!isRecord(raw)) return null;
  const day = asString(raw.day);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const tokensUsed = asFiniteNumber(raw.tokensUsed);
  const budget = asFiniteNumber(raw.budget);
  const softBudget = asFiniteNumber(raw.softBudget);
  if (tokensUsed === null || budget === null || softBudget === null) return null;
  if (tokensUsed < 0 || budget <= 0 || softBudget < 0) return null;

  // The mode is always re-derived from the very budget fields the endpoint
  // returned — identical math to the API's aiSpendModeFor, so the badge can
  // never disagree with the numbers beside it (self-heals a stale/wrong mode).
  const breakerState = deriveBreakerState(tokensUsed, softBudget, budget);

  const byRoute: Record<string, number> = {};
  if (isRecord(raw.byRoute)) {
    for (const [tag, tokens] of Object.entries(raw.byRoute)) {
      const value = asFiniteNumber(tokens);
      if (!tag || value === null || value < 0) continue;
      byRoute[tag] = value;
    }
  }

  return {
    day,
    tokensUsed,
    budget,
    softBudget,
    breakerState,
    ledgerDegraded: raw.ledgerDegraded === true,
    byRoute,
  };
}

/** Canonical surfaces first, then any future tags alphabetically. */
export function orderedRouteEntries(byRoute: Record<string, number>): Array<[string, number]> {
  const canonical = ['platform-ai', 'store-chat', 'seller-ai', 'unattributed'];
  const extras = Object.keys(byRoute)
    .filter((tag) => !canonical.includes(tag))
    .sort();
  return [...canonical, ...extras]
    .filter((tag) => tag in byRoute)
    .map((tag) => [tag, byRoute[tag]] as [string, number]);
}

/** Human label for a route tag; unknown tags read as Title Case, not raw IDs. */
export function formatRouteTagLabel(tag: string): string {
  const labels: Record<string, string> = {
    'platform-ai': 'Platform AI',
    'store-chat': 'Store chat',
    'seller-ai': 'Seller AI',
    unattributed: 'Unattributed',
  };
  if (tag in labels) return labels[tag] ?? 'Unattributed';
  const cleaned = tag.replace(/[-_]+/g, ' ').trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : 'Unattributed';
}

/** Percent of budget used, for the progress bar and the header figure. */
export function usagePercent(used: number, budget: number): number {
  if (!Number.isFinite(used) || !Number.isFinite(budget) || budget <= 0) return 0;
  return Math.min(100, Math.max(0, (used / budget) * 100));
}

/** Share of today's spend attributed to one surface, as a percent string. */
export function routeShare(tokens: number, total: number): string {
  if (!Number.isFinite(tokens) || !Number.isFinite(total) || total <= 0) return '—';
  return `${Math.round((tokens / total) * 100)}%`;
}

export async function getAdminAIUsage(): Promise<AdminAIUsage> {
  const { data } = await apiGet<unknown>('/admin/ai-usage');
  const usage = normalizeAIUsage(data);
  if (!usage) {
    throw new Error('AI usage response was not in the expected shape.');
  }
  return usage;
}
