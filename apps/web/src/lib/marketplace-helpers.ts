import { BUSINESS_TAXONOMY } from '@easyshop/shared';

const CATEGORY_NAME_BY_ID = new Map<string, string>(
  BUSINESS_TAXONOMY.map((cat) => [cat.id, cat.name]),
);

/** Resolves a taxonomy category ID to its display name with a clean fallback. */
export function getCategoryName(categoryId: string | undefined | null): string {
  if (!categoryId) return 'Marketplace';
  const match = CATEGORY_NAME_BY_ID.get(categoryId);
  if (match) return match;
  return categoryId
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/** Formats singular/plural labels cleanly (e.g. "1 rating" vs "2 ratings"). */
export function formatCountLabel(count: number, singular: string, plural?: string): string {
  const safe = Number.isFinite(count) ? count : 0;
  const word = safe === 1 ? singular : (plural ?? `${singular}s`);
  return `${safe} ${word}`;
}

/** Normalizes auth email input (trims surrounding spaces and lowercases). */
export function normalizeAuthEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Converts user-entered USD dollars string ("50" or "49.99") to integer cents. */
export function dollarsInputToCents(raw: string | undefined | null): string {
  if (!raw) return '';
  const cleaned = raw.trim();
  if (!cleaned) return '';
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return '';
  return String(Math.round(num * 100));
}

/** Converts URL `minPriceCents`/`maxPriceCents` back into dollar string for inputs. */
export function centsToDollarsInput(rawCents: string | undefined | null): string {
  if (!rawCents) return '';
  const num = Number(rawCents);
  if (!Number.isFinite(num) || num < 0) return '';
  const dollars = num / 100;
  return Number.isInteger(dollars) ? String(dollars) : dollars.toFixed(2);
}

/** Resolves a product slug from either dynamic route param, pathname, or `?slug=`. */
export function resolveProductSlug(
  paramSlug: string | undefined,
  pathname?: string,
  searchSlug?: string | null,
): string {
  if (paramSlug && paramSlug !== 'index') return paramSlug;
  if (searchSlug && searchSlug.trim()) return searchSlug.trim();
  if (pathname) {
    const parts = pathname.split('/').filter(Boolean);
    const i = parts.indexOf('product');
    if (i >= 0 && parts[i + 1] && parts[i + 1] !== 'index') {
      return parts[i + 1]!;
    }
  }
  return 'index';
}
