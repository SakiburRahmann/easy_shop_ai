import type { PaginatedMeta } from '@easyshop/shared';
import { apiGet } from '../../lib/api-client';
import { asNumber, asString, isRecord, normalizePage, type PageResult } from './normalize';

// ---------------------------------------------------------------------------
// Admin action audit trail — web-side types + pure display helpers for
// GET /admin/action-log (migration 2016, written by apps/api/src/lib/audit.ts).
// The API returns camelCase entries; these helpers normalize defensively and
// turn the stored details jsonb (from/to captures, batch reports, plain
// values) into short human-readable change summaries so an incident reviewer
// reads "status: active → suspended" instead of raw JSON.
// ---------------------------------------------------------------------------

/** One audit-trail row as returned by GET /admin/action-log. */
export interface AdminActionEntry {
  id: string;
  actorId: string;
  action: string;
  entityKind: string;
  entityId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface AdminActionLogParams {
  page?: number;
  limit?: number;
  actorId?: string;
  entityKind?: string;
  entityId?: string;
}

/** Entity kinds written by apps/api/src/lib/audit.ts call sites today. */
export const ENTITY_KINDS = ['store', 'product', 'product-review', 'store-review', 'qna', 'user'] as const;

/**
 * Query string for the trail call, built with the same semantics as the
 * barrel's buildQuery (skip undefined/null/'' values). Duplicated as a tiny
 * pure export instead of importing the commerce/api barrel: every storefront
 * route imports that barrel, and adding the trail client to it pushed
 * /compare, /product and /store over their RFC-004 budgets (the /compare
 * route has 26 bytes of headroom on main — any shared chunk reshuffle lands
 * it over). Only the admin surfaces import this module, so this keeps every
 * untouched route byte-identical to main. Imports stay relative + alias-free
 * so the test file is runnable by tsx from the repo root, matching CI.
 */
export function buildActionLogQuery(params: {
  page: number;
  limit: number;
  actorId?: string;
  entityKind?: string;
  entityId?: string;
}): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

/** Typed client for the trail. */
export async function getAdminActionLog(params: AdminActionLogParams = {}): Promise<PageResult<AdminActionEntry>> {
  const page = params.page ?? 1;
  const limit = params.limit ?? 15;
  const { data, meta } = await apiGet<unknown, PaginatedMeta>(
    `/admin/action-log${buildActionLogQuery({ page, limit, actorId: params.actorId, entityKind: params.entityKind, entityId: params.entityId })}`,
  );
  return normalizeActionLog(data, meta, page, limit);
}

/** UUIDs are only disambiguation aids in the console — show the head, keep the full value in `title`. */
export function shortId(id: string): string {
  const text = asString(id);
  return text.length > 10 ? `${text.slice(0, 10)}…` : text;
}

/** Normalize one raw trail row; junk rows are dropped (null) rather than guessed. */
export function normalizeActionEntry(raw: unknown): AdminActionEntry | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.id);
  if (!id) return null;
  const details = isRecord(raw.details) ? raw.details : {};
  return {
    id,
    actorId: asString(raw.actorId),
    action: asString(raw.action),
    entityKind: asString(raw.entityKind),
    entityId: asString(raw.entityId),
    details,
    createdAt: asString(raw.createdAt),
  };
}

/** Normalize the paginated action-log response into a PageResult. */
export function normalizeActionLog(
  data: unknown,
  meta?: unknown,
  page = 1,
  limit = 15,
): PageResult<AdminActionEntry> {
  const rawRows = Array.isArray(data) ? data : [];
  const items = rawRows
    .map((row) => normalizeActionEntry(row))
    .filter((row): row is AdminActionEntry => row !== null);
  return normalizePage<AdminActionEntry>(items, meta, page, limit);
}

/** 'store.status_update' -> 'Store status update'; unknown shapes pass through untouched. */
export function formatActionLabel(action: string): string {
  const text = asString(action);
  if (!text) return '';
  if (!/^[a-z0-9_.]+$/.test(text)) return text;
  const label = text
    .split('.')
    .filter(Boolean)
    .map((token) => token.replace(/_/g, ' ').trim())
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return label ? label.charAt(0).toUpperCase() + label.slice(1) : '';
}

/** 'product-review' -> 'Product review', 'qna' -> 'Q&A'; unknown kinds pass through. */
export function formatEntityKind(kind: string): string {
  const text = asString(kind);
  if (text === 'qna') return 'Q&A';
  if (!text) return '';
  if (!/^[a-z0-9-]+$/.test(text)) return text;
  const label = text
    .split('-')
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return label ? label.charAt(0).toUpperCase() + label.slice(1) : '';
}

function formatDetailValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

/** Render one details key: from/to captures read as "key: from → to". */
function formatDetailPart(key: string, value: unknown): string | null {
  if (isRecord(value)) {
    const hasFromTo = 'from' in value || 'to' in value;
    if (hasFromTo) {
      return `${key}: ${formatDetailValue(value.from)} → ${formatDetailValue(value.to)}`;
    }
    const requested = asNumber(value.requested, Number.NaN);
    const notFound = asNumber(value.notFound, Number.NaN);
    if (!Number.isNaN(requested) && !Number.isNaN(notFound)) {
      const ok = requested - notFound;
      return `${key}: ${requested} requested, ${ok} applied${notFound > 0 ? `, ${notFound} not found` : ''}`;
    }
    return null;
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return `${key}: ${formatDetailValue(value)}`;
  }
  return null;
}

/**
 * details jsonb -> one short human line ("status: active → suspended · batch: 100 requested, 97 applied, 3 not found").
 * Returns null when nothing printable remains — the UI then shows only who/what/when.
 */
export function summarizeDetails(details: Record<string, unknown>): string | null {
  if (!isRecord(details)) return null;
  const parts = Object.entries(details)
    .map(([key, value]) => formatDetailPart(key, value))
    .filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(' · ') : null;
}
