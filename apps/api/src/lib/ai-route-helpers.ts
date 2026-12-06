export interface NormalizedAiDiscount {
  code: string;
  description: string;
  type: 'percentage' | 'fixed';
  value: number;
  minOrderCents: number;
}

/**
 * Parses an AI JSON payload even if a fallback model wrapped it in markdown
 * fences or prefixed explanatory prose. Returns null if no valid JSON object
 * can be extracted.
 */
export function parseStructuredAiJson(rawText: string | null | undefined): Record<string, unknown> | null {
  if (typeof rawText !== 'string') return null;
  let cleaned = rawText.trim();
  if (!cleaned) return null;

  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    cleaned = fenced[1].trim();
  }

  const tryParse = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return tryParse(cleaned.slice(firstBrace, lastBrace + 1));
  }
  return null;
}

/**
 * Builds a URL-safe product slug and prevents leading hyphens when titles
 * consist solely of punctuation or non-ASCII characters.
 */
export function buildSafeProductSlug(title: string, suffix?: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  const tail = (suffix ?? Date.now().toString().slice(-4)).replace(/[^a-z0-9]/gi, '').toLowerCase() || '1';
  return `${base || 'item'}-${tail}`;
}

/**
 * Normalizes AI-proposed promo codes and ensures percentage discounts stay
 * bounded to 1..100 while fixed discounts remain positive integers.
 */
export function normalizeAiDiscountInput(raw: unknown): NormalizedAiDiscount | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const code = String(rec.code ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
  if (code.length < 2) return null;

  const type = rec.type === 'fixed' ? 'fixed' : 'percentage';
  const rawVal = Number(rec.value ?? 10);
  const finiteVal = Number.isFinite(rawVal) ? Math.round(rawVal) : 10;
  const value = type === 'percentage' ? Math.min(100, Math.max(1, finiteVal)) : Math.max(1, finiteVal);

  const rawMin = Number(rec.minOrderCents ?? 0);
  const minOrderCents = Number.isFinite(rawMin) ? Math.max(0, Math.round(rawMin)) : 0;

  return {
    code,
    description: String(rec.description || 'Created by Seller AI').slice(0, 240),
    type,
    value,
    minOrderCents,
  };
}
