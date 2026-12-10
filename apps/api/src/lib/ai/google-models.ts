import type { FunctionDeclaration, Schema } from '@google/genai';

export interface GoogleGenerateInputLike {
  systemInstruction: string;
  prompt: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  imageBase64?: string;
  imageMimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  responseSchema?: Schema;
  tools?: FunctionDeclaration[];
}

export const GOOGLE_AI_PRIMARY_MODEL = 'gemini-3.5-flash-lite';

/**
 * Ordered Google AI Studio free-tier fallback chain per requirement
 * (owner message 2026-12-06 02:26 UTC):
 * 1. gemini-3.5-flash-lite (500 RPD — primary: fastest & highest reasoning quality)
 * 2. gemma-4-31b-it        (14.5k RPD — dense 31B)
 * 3. gemma-4-26b-a4b-it    (14.5k RPD — 26B MoE)
 * 4. gemini-3.1-flash-lite (500 RPD)
 * 5+. Remaining VERIFIED-LIVE free Google AI Studio chat models ordered latest -> oldest.
 *
 * Tail audit 2026-12-09 (AI Studio docs + LiteLLM Dec-2026 model list):
 * - 'gemini-3-flash' was a WRONG ID — the live model is 'gemini-3-flash-preview'
 *   (the bare ID 404'd on every fallback walk past position 4).
 * - 'gemini-2.5-flash' was REMOVED: deprecated since 2026-12-01, requests auto-route
 *   to gemini-3.5-flash-lite, i.e. the SAME quota as the primary — a provably dead entry.
 * - 'gemini-2.5-flash-lite' was REMOVED: AI Studio docs restrict it to accounts that
 *   actively used it in the past — not reliably available to this project's key.
 * - 'gemma-3-12b-it' / 'gemma-3-4b-it' were REMOVED: absent from the current Gemini API
 *   model list (only gemma-3-27b-it is still hosted).
 * - 'gemini-2.0-flash' / 'gemini-2.0-flash-lite' were REMOVED: shut down per AI Studio
 *   "Previous models".
 * - Paid-price chat models (gemini-3.6/3.7/3.8-flash, 3.1-pro-preview) are deliberately
 *   NOT added: free-tier availability is unverified, and a 403 on them would classify as
 *   global_unavailable and abort the WHOLE Google chain (see classifyGoogleApiError).
 * Re-verify this tail against the current AI Studio model list before editing again.
 */
export const GOOGLE_AI_MODEL_FALLBACK_CHAIN = [
  'gemini-3.5-flash-lite',
  'gemma-4-31b-it',
  'gemma-4-26b-a4b-it',
  'gemini-3.1-flash-lite',
  'gemini-3-flash-preview',
  'gemma-3-27b-it',
] as const;

export type GoogleErrorKind =
  | 'global_unavailable'
  | 'rate_limited'
  | 'model_unavailable'
  | 'unsupported_feature'
  | 'transient'
  | 'fatal';

const RATE_LIMIT_COOLDOWN_MS = 5 * 60_000; // 5 minutes
const MODEL_MISSING_COOLDOWN_MS = 30 * 60_000; // 30 minutes
const TRANSIENT_COOLDOWN_MS = 30_000; // 30 seconds

/**
 * Build the deduplicated Google AI Studio model fallback chain.
 * - If customFallbackCsv is provided, honors [configuredModel, ...customList].
 * - Otherwise starts with configuredModel (default gemini-3.5-flash-lite)
 *   followed by the remaining models in GOOGLE_AI_MODEL_FALLBACK_CHAIN.
 */
export function buildGoogleModelChain(
  configuredModel?: string,
  customFallbackCsv?: string
): string[] {
  const seen = new Set<string>();
  const chain: string[] = [];

  const pushUnique = (raw: string | undefined) => {
    const clean = (raw ?? '').trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    chain.push(clean);
  };

  pushUnique(configuredModel || GOOGLE_AI_PRIMARY_MODEL);

  const customList = (customFallbackCsv ?? '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);

  if (customList.length > 0) {
    for (const model of customList) pushUnique(model);
  } else {
    for (const model of GOOGLE_AI_MODEL_FALLBACK_CHAIN) pushUnique(model);
  }

  return chain;
}

export function classifyGoogleApiError(err: unknown): GoogleErrorKind {
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();

  // Edge region block or invalid/revoked API key affects every Google AI Studio model equally;
  // abort the Google chain immediately so the in-region Workers AI fallback engages cleanly.
  if (
    status === 403 ||
    msg.includes('failed_precondition') ||
    msg.includes('user location is not supported') ||
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid') ||
    msg.includes('permission_denied') ||
    msg.includes('status":403') ||
    msg.includes(' 403')
  ) {
    return 'global_unavailable';
  }

  // Daily free quota / RPM / TPM exhaustion on this specific model -> immediately fall back.
  if (
    status === 429 ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit') ||
    msg.includes('rate-limit') ||
    msg.includes('too many requests')
  ) {
    return 'rate_limited';
  }

  // Model ID retired, preview removed, or unavailable in project -> fall back to next model.
  if (
    status === 404 ||
    msg.includes('404') ||
    msg.includes('not_found') ||
    msg.includes('is not found') ||
    msg.includes('not supported for generatecontent')
  ) {
    return 'model_unavailable';
  }

  // Unsupported request feature on a specific model (e.g. developer instruction / json mode).
  if (
    status === 400 ||
    msg.includes('developer instruction is not enabled') ||
    msg.includes('function calling is not enabled') ||
    msg.includes('json mode is not enabled') ||
    msg.includes('response_mime_type') ||
    msg.includes('invalid_argument')
  ) {
    return 'unsupported_feature';
  }

  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('unavailable') ||
    msg.includes('overloaded') ||
    msg.includes('timed out') ||
    msg.includes('etimedout') ||
    msg.includes('fetch failed')
  ) {
    return 'transient';
  }

  return 'fatal';
}

export function cooldownMsForGoogleError(kind: GoogleErrorKind): number {
  switch (kind) {
    case 'rate_limited':
      return RATE_LIMIT_COOLDOWN_MS;
    case 'model_unavailable':
      return MODEL_MISSING_COOLDOWN_MS;
    case 'transient':
      return TRANSIENT_COOLDOWN_MS;
    default:
      return 0;
  }
}

export class GoogleModelCooldownTracker {
  private readonly expiresAt = new Map<string, number>();
  private readonly maxEntries = 64;

  isCoolingDown(model: string, now = Date.now()): boolean {
    const exp = this.expiresAt.get(model);
    if (exp === undefined) return false;
    if (exp <= now) {
      this.expiresAt.delete(model);
      return false;
    }
    return true;
  }

  markFailed(model: string, cooldownMs: number, now = Date.now()): void {
    if (cooldownMs <= 0) return;
    if (this.expiresAt.size >= this.maxEntries && !this.expiresAt.has(model)) {
      const oldestKey = this.expiresAt.keys().next().value;
      if (oldestKey) this.expiresAt.delete(oldestKey);
    }
    this.expiresAt.set(model, now + cooldownMs);
  }

  /**
   * Returns models in chain order that are not currently in cooldown.
   * If all models in the chain are cooling down, returns the 2 with the earliest
   * expiry so a fresh request can still detect when daily quotas reset.
   */
  pickCandidates(chain: string[], now = Date.now()): string[] {
    const ready = chain.filter((m) => !this.isCoolingDown(m, now));
    if (ready.length > 0) return ready;
    return [...chain]
      .sort((a, b) => (this.expiresAt.get(a) ?? 0) - (this.expiresAt.get(b) ?? 0))
      .slice(0, Math.min(2, chain.length));
  }

  clear(): void {
    this.expiresAt.clear();
  }
}

export function supportsNativeSystemAndSchema(model: string): boolean {
  const normalized = model.trim().toLowerCase();
  // Legacy Gemma (gemma-3 / gemma-2) on Google AI Studio rejects systemInstruction and responseMimeType.
  if (normalized.startsWith('gemma-3') || normalized.startsWith('gemma-2')) {
    return false;
  }
  return true;
}

export interface BuiltGoogleGeneratePayload {
  contents: Array<{
    role: 'user' | 'model';
    parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>;
  }>;
  config: Record<string, unknown>;
  usedInlineSystem: boolean;
}

/**
 * Builds a concrete EXAMPLE object from a JSON schema: walks OBJECT properties
 * (required ones carry real meaning, optional keys still show the expected
 * shape), ARRAY → one example item, BOOLEAN → false, STRING → a placeholder,
 * NUMBER/INTEGER → 0. Used by schemaShapeInstruction so schema-less endpoints
 * see the ANSWER shape instead of the raw schema JSON.
 */
export function exampleFromSchema(schema: unknown): unknown {
  if (!schema || typeof schema !== 'object') return {};
  const s = schema as Record<string, unknown>;
  const type = typeof s.type === 'string' ? s.type.toUpperCase() : 'OBJECT';
  if (type === 'OBJECT' && s.properties && typeof s.properties === 'object' && !Array.isArray(s.properties)) {
    const out: Record<string, unknown> = {};
    for (const [key, prop] of Object.entries(s.properties as Record<string, unknown>)) {
      out[key] = exampleFromSchema(prop);
    }
    return out;
  }
  if (type === 'ARRAY') return [exampleFromSchema(s.items)];
  if (type === 'BOOLEAN') return false;
  if (type === 'STRING') return '<text>';
  return 0;
}

/**
 * Schema instruction for endpoints WITHOUT native JSON-schema support (the
 * Workers AI binding, Gemma compatibility mode). Pastes the ANSWER shape — a
 * concrete example derived from the schema — instead of the raw schema JSON.
 * At temperature 0.2 the fallback models sometimes complete a pasted schema
 * TEMPLATE verbatim ({"type":"OBJECT","properties":{"reply":"<grounded
 * answer>"},...}): the content is correct but the wrapper defeats reply
 * extraction downstream (maintainer production RCA 2026-12-10, soniclabs-audio
 * [price-grounding]). Mimicking an example that IS the answer shape yields a
 * usable object directly.
 */
export function schemaShapeInstruction(schema: unknown): string {
  if (!schema || typeof schema !== 'object') {
    return '\n\nYou MUST reply with a single valid JSON object and nothing else (no markdown fences, no commentary).';
  }
  return `\n\nRespond with ONLY one JSON object having EXACTLY these top-level keys — this is the answer format itself, so reply with the filled object and never wrap it in schema-template keys such as type, properties, or required (no markdown fences, no commentary):\n${JSON.stringify(
    exampleFromSchema(schema)
  )}`;
}

export function buildGoogleGeneratePayload(
  model: string,
  input: GoogleGenerateInputLike,
  options: { forceInlineSystem?: boolean } = {}
): BuiltGoogleGeneratePayload {
  const nativeFeatures = !options.forceInlineSystem && supportsNativeSystemAndSchema(model);

  const contents: BuiltGoogleGeneratePayload['contents'] = [];
  if (input.history && input.history.length > 0) {
    for (const turn of input.history.slice(-12)) {
      contents.push({
        role: turn.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: turn.content }],
      });
    }
  }

  const userParts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
  if (input.imageBase64) {
    const cleanedBase64 = input.imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
    userParts.push({
      inlineData: {
        mimeType: input.imageMimeType || 'image/jpeg',
        data: cleanedBase64,
      },
    });
  }

  if (nativeFeatures) {
    userParts.push({ text: input.prompt });
    contents.push({ role: 'user', parts: userParts });

    const config: Record<string, unknown> = {
      systemInstruction: input.systemInstruction,
    };
    const hasTools = Boolean(input.tools && input.tools.length > 0);
    // Gemini API rejects responseMimeType: application/json when function calling tools are also attached.
    if (input.responseSchema && !hasTools) {
      config.responseMimeType = 'application/json';
      config.responseSchema = input.responseSchema;
    }
    if (hasTools) {
      config.tools = [{ functionDeclarations: input.tools }];
    }
    return { contents, config, usedInlineSystem: false };
  }

  // Compatibility mode for Gemma 3 / endpoints without native systemInstruction or JSON schema:
  const schemaInstruction =
    input.responseSchema && typeof input.responseSchema === 'object'
      ? schemaShapeInstruction(input.responseSchema)
      : '';
  const toolInstruction = input.tools?.length
    ? `\n\nAvailable tools: ${input.tools.map((t) => t.name).join(', ')}.`
    : '';

  const inlinePrompt = [
    `[SYSTEM INSTRUCTIONS]\n${input.systemInstruction}${schemaInstruction}${toolInstruction}`,
    `[USER REQUEST]\n${input.prompt}`,
  ].join('\n\n');

  userParts.push({ text: inlinePrompt });
  contents.push({ role: 'user', parts: userParts });

  return { contents, config: {}, usedInlineSystem: true };
}
