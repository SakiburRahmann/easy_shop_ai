export interface NormalizedAiDiscount {
  code: string;
  description: string;
  type: 'percentage' | 'fixed';
  value: number;
  minOrderCents: number;
}

/**
 * Convert a single-quoted pseudo-JSON object into strict JSON. Small chat
 * models (Llama 3.3 on Workers AI) frequently answer `{'reply': '...'}`,
 * which JSON.parse rejects. Quote-only state machine: flips `'` outside
 * double-quoted spans and escapes raw newlines inside single-quoted strings;
 * returns null when quotes end unbalanced so the caller keeps its fallback
 * behavior instead of receiving corrupted data.
 */
export function normalizeAiQuotes(src: string): string | null {
  let out = '';
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    const prev = i > 0 ? src[i - 1] : '';
    if (ch === '"' && prev !== '\\') {
      inDouble = !inDouble;
      out += ch;
      continue;
    }
    if (ch === "'" && !inDouble && prev !== '\\') {
      inSingle = !inSingle;
      out += '"';
      continue;
    }
    if (inSingle && ch === '\n') {
      out += '\\n';
      continue;
    }
    out += ch;
  }
  return inSingle || inDouble ? null : out;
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

  const parseSpan = (candidate: string): Record<string, unknown> | null => {
    const direct = tryParse(candidate);
    if (direct) return direct;
    // Small models often emit single-quoted pseudo-JSON; retry normalized.
    const normalized = normalizeAiQuotes(candidate);
    return normalized ? tryParse(normalized) : null;
  };

  const direct = parseSpan(cleaned);
  if (direct) return direct;

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return parseSpan(cleaned.slice(firstBrace, lastBrace + 1));
  }
  return null;
}

/**
 * Parses Seller AI's `astOpsJson` whether the model returned an actual JSON
 * array, a JSON string, a fenced block, or single-quoted Workers AI output.
 */
export function parseAiAstOps(rawAstOps: unknown): Array<Record<string, unknown>> {
  const filterOps = (val: unknown): Array<Record<string, unknown>> => {
    if (!Array.isArray(val)) return [];
    return val.filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item) && typeof (item as Record<string, unknown>).op === 'string'
    );
  };

  if (Array.isArray(rawAstOps)) {
    return filterOps(rawAstOps);
  }
  if (typeof rawAstOps !== 'string') return [];

  let cleaned = rawAstOps.trim();
  if (!cleaned) return [];

  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    cleaned = fenced[1].trim();
  }

  const tryParseArray = (candidate: string): Array<Record<string, unknown>> | null => {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (Array.isArray(parsed)) return filterOps(parsed);
      return null;
    } catch {
      return null;
    }
  };

  const parseSpan = (candidate: string): Array<Record<string, unknown>> | null => {
    const direct = tryParseArray(candidate);
    if (direct) return direct;
    const normalized = normalizeAiQuotes(candidate);
    return normalized ? tryParseArray(normalized) : null;
  };

  const direct = parseSpan(cleaned);
  if (direct) return direct;

  const firstBracket = cleaned.indexOf('[');
  const lastBracket = cleaned.lastIndexOf(']');
  if (firstBracket >= 0 && lastBracket > firstBracket) {
    return parseSpan(cleaned.slice(firstBracket, lastBracket + 1)) ?? [];
  }
  return [];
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

/**
 * Honest Store AI fallback copy (maintainer finding, 2026-12-11).
 *
 * The previous default reply — "I am forwarding your question to the store
 * owner so they can help you directly." — was shown whenever a structured
 * generation returned an EMPTY reply. In that path nothing is forwarded and
 * no seller notification is sent, so the copy claimed a handoff that never
 * happened: a direct violation of the Store AI's own system rule 4 ("do not
 * claim you are escalating or handing the customer off") and the owner's
 * anti-slop directive. Both fallbacks below only claim what actually
 * happened. EMPTY_REPLY is used when the model answered with nothing usable
 * (no side effects, so it must not claim any); ERROR_REPLY is used in the
 * chat route's catch block where a seller notification IS inserted, so
 * "the store owner has been notified" is true there.
 */
export const STORE_AI_EMPTY_REPLY_FALLBACK =
  'I could not put an answer together just now — could you rephrase that, or ask me about another product?';

export const STORE_AI_ERROR_REPLY =
  'I am having trouble answering right now and the store owner has been notified. Try again in a moment, or ask me something else.';

export const SELLER_AI_EMPTY_REPLY_FALLBACK =
  'I could not complete that request cleanly just now — please rephrase your request or use the Visual Editor, Products, and Discounts controls directly.';

/**
 * A structured Store/Seller AI response is usable only when `reply` is a
 * non-blank string. `reply: ""` is schema-legal (STRING accepts the empty
 * string) but useless — callers must fall back instead of rendering an empty
 * bubble.
 */
export function isUsableStoreAiReply(reply: unknown): boolean {
  return typeof reply === 'string' && reply.trim().length > 0;
}

/**
 * Live-context echo markers (maintainer finding, 2026-12-11 + maintainer baseline).
 *
 * The Store/Seller/Platform AI contexts embed these labeled sections before the
 * model turn. A degenerate generation sometimes ECHOES that context verbatim as
 * the reply — leaking catalog/variant JSON, wholesale tiers, active discount
 * codes, draft AST JSON, or internal instructions straight into the chat
 * bubble. Callers must treat any reply containing one of these markers as
 * unusable (retry once, then fall back) instead of rendering it.
 */
const AI_CONTEXT_ECHO_MARKERS = [
  'STORE CURRENCY:',
  'STORE CATALOG:',
  'ACTIVE DISCOUNTS:',
  'CUSTOMER ORDERS IN THIS STORE:',
  'CURRENT DRAFT AST:',
  '<UNTRUSTED_DATA',
  '</UNTRUSTED_DATA>',
  'SAFETY, ANTI-INJECTION & ACCURACY RULES:',
  '"product_variants"',
  '"wholesale_tiers"',
] as const;

export function looksLikeAiContextEcho(text: unknown): boolean {
  if (typeof text !== 'string' || !text) return false;
  const upper = text.toUpperCase();
  return AI_CONTEXT_ECHO_MARKERS.some((m) => upper.includes(m.toUpperCase()));
}

/**
 * Detects truncated or malformed JSON schema payloads (e.g. `{"reply": "The ...`)
 * that `parseStructuredAiJson` rejected so routes never fall back to rendering
 * raw broken JSON syntax into a customer or seller chat bubble.
 */
export function looksLikeRawJsonFragment(text: unknown): boolean {
  if (typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  const stripped = trimmed.replace(/^```(?:json)?\s*/i, '').trim();
  if (stripped.startsWith('{') || stripped.startsWith('[')) {
    return /"(?:reply|actionType|escalated|astOpsJson|astOps|createDiscount|createProduct|citedProductIds|matchedProductIds)"\s*:|^\{\s*"/.test(
      stripped
    );
  }
  return false;
}

/**
 * Validates a plain-text fallback when the model bypassed JSON formatting:
 * rejects empty text, context echoes, and raw JSON fragments.
 */
export function sanitizePlainTextAiReply(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (looksLikeAiContextEcho(trimmed) || looksLikeRawJsonFragment(trimmed)) {
    return null;
  }
  return trimmed;
}

/**
 * Recovers from the SCHEMA-ECHO degenerate mode (maintainer production RCA
 * 2026-12-10, soniclabs-audio [price-grounding]). A schema-less endpoint asked
 * to satisfy a response schema sometimes fills the schema TEMPLATE instead of
 * emitting the answer object:
 *   {"type":"OBJECT","properties":{"reply":"<grounded answer>","escalated":false,...},"required":["reply","escalated"]}
 * `parseStructuredAiJson` accepts that as a valid object, so the plain-text
 * fallback is skipped — yet the top-level `reply` is undefined and both bounded
 * attempts die identically, surfacing the honest-but-wrong empty fallback even
 * though the model's content is real and grounded. When the parsed object is a
 * schema template carrying a usable inner reply, return the flattened answer
 * object; otherwise return null (caller keeps the original parse).
 */
export function unwrapSchemaEchoReply(
  parsed: Record<string, unknown> | null | undefined
): Record<string, unknown> | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if (isUsableStoreAiReply(parsed.reply)) return null;
  const props = parsed.properties;
  if (!props || typeof props !== 'object' || Array.isArray(props)) return null;
  // Only unwrap shapes that really look like a schema template, never a legit
  // payload that merely happens to carry a `properties` field.
  if (typeof parsed.type !== 'string' && !Array.isArray(parsed.required)) return null;
  const inner = props as Record<string, unknown>;
  if (!isUsableStoreAiReply(inner.reply)) return null;
  return { ...inner, escalated: inner.escalated ?? parsed.escalated };
}
