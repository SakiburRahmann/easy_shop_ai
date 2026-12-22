import type { AIProvider, AIGenerateInput, AIGenerateResult } from './provider.js';
import { AIUnavailableError } from './provider.js';
import type { Env } from '../types.js';
import type { RateLimitDoNamespace } from '../rate-limit.js';

// ---------------------------------------------------------------------------
// Global daily AI-spend circuit breaker + token ledger (AI-04, Charter §9.8).
//
// Charter 9.8 requires, verbatim: "a global AI-spend circuit breaker that
// falls back to a lighter model and then to a clear 'AI is busy' message".
// Free tiers (Google AI Studio, Workers AI) are finite, and the `ai` route
// brake caps REQUESTS per client — nothing caps the platform-WIDE token
// spend. This module closes that gap, invisibly (§9.8: "Normal users must
// never notice any of it"):
//
//   normal    — every AI call flows through the normal model chain.
//   economy   — daily spend >= softBudget: calls carry the `economy` hint,
//               which prefers the cheapest capable model first (the tail of
//               the configured Google chain; Workers AI is already light).
//   exhausted — daily spend >= budget: AIUnavailableError with code
//               AI_BUDGET_EXHAUSTED and a constant user-safe message. All
//               three AI routes already degrade gracefully on that error
//               (Platform AI keyword fallback, Store AI canned reply,
//               Seller AI "temporarily unavailable" notice).
//
// Accounting is a UTC-day token ledger:
//   - production: the SAME RateLimiterDO class under a dedicated DO id
//     (`ai-spend`), via a new /spend route — no wrangler.toml changes, the
//     limiters-sync invariant (every createRateLimiter bucket needs its own
//     ratelimit binding namespace) stays untouched because this is NOT a
//     createRateLimiter bucket.
//   - dev/test (no DO binding): a per-process memory ledger. The breaker
//     then becomes advisory (isolate-local), the same degradation
//     philosophy as rate-limit.ts layer 2. A ledger OUTAGE must never take
//     AI down: snapshot failures fail OPEN (breaker stays silent, spend
//     undercounts) — this is a cost guard, not a security brake.
//
// What is counted: chat/generation calls only (structured + multimodal).
// Embeddings run on @cf/baai/bge-m3 (an un-metered-by-tokens embedding
// model, an order of magnitude cheaper) and are intentionally not ledged.
// Failed generations record nothing (billed usage only exists for
// successful responses); when a provider omits usage metadata, tokens are
// ESTIMATED from payload size (ESTIMATE_CHARS_PER_TOKEN) and flagged.
// ---------------------------------------------------------------------------

export const AI_BUSY_MESSAGE = 'AI is busy right now. Please try again soon.';
export const AI_BUDGET_EXHAUSTED_CODE = 'AI_BUDGET_EXHAUSTED';

/** Sensible free-tier-safe default until the founder tunes the env var. */
export const DEFAULT_AI_DAILY_TOKEN_BUDGET = 2_000_000;
export const DEFAULT_AI_SPEND_SOFT_RATIO = 0.8;

/** Refuse absurd per-record values from a buggy provider response. */
const MAX_TOKENS_PER_RECORD = 10_000_000;
/** Rough BPE-style chars-per-token for the estimation fallback. */
const ESTIMATE_CHARS_PER_TOKEN = 4;
/** Ledger route tags are short slugs (see routeTag on AIGenerateInput). */
const MAX_ROUTE_TAG_LENGTH = 32;
const ROUTE_TAG_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;
/** Keep a week of day-ledgers for observability; purge older ones lazily. */
const LEDGER_RETENTION_DAYS = 7;

export type AISpendMode = 'normal' | 'economy' | 'exhausted';

export interface AISpendConfig {
  budget: number;
  softBudget: number;
}

export interface AISpendState {
  day: string;
  used: number;
  byRoute: Record<string, number>;
}

export interface AISpendSnapshot extends AISpendState {
  budget: number;
  softBudget: number;
  mode: AISpendMode;
}

export interface AISpendLedger {
  /** Add `tokens` to today's ledger under `route`. Best-effort. */
  record(tokens: number, route: string): Promise<void>;
  /** Today's ledger totals. Throws only on an infrastructure outage. */
  snapshot(): Promise<AISpendState>;
}

/** UTC calendar day key (the ledger resets at midnight UTC). */
export function utcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function normalizeRouteTag(raw: string | undefined): string {
  const clean = (raw ?? '').trim().toLowerCase();
  return ROUTE_TAG_PATTERN.test(clean) ? clean : 'unattributed';
}

export function clampLedgerTokens(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(Math.floor(raw), MAX_TOKENS_PER_RECORD);
}

export function resolveAISpendConfig(env: Pick<Env, 'AI_DAILY_TOKEN_BUDGET' | 'AI_SPEND_SOFT_RATIO'>): AISpendConfig {
  const budgetRaw = Number(env.AI_DAILY_TOKEN_BUDGET);
  const budget =
    Number.isFinite(budgetRaw) && budgetRaw > 0 ? Math.floor(budgetRaw) : DEFAULT_AI_DAILY_TOKEN_BUDGET;
  const ratioRaw = Number(env.AI_SPEND_SOFT_RATIO);
  const softRatio =
    Number.isFinite(ratioRaw) && ratioRaw > 0 && ratioRaw < 1 ? ratioRaw : DEFAULT_AI_SPEND_SOFT_RATIO;
  // Soft threshold is floor() so `exhausted` stays strictly above it.
  const softBudget = Math.min(budget - 1, Math.floor(budget * softRatio));
  return { budget, softBudget: Math.max(0, softBudget) };
}

export function aiSpendModeFor(used: number, config: AISpendConfig): AISpendMode {
  if (used >= config.budget) return 'exhausted';
  if (used >= config.softBudget) return 'economy';
  return 'normal';
}

/** Rough token estimate when a provider response carries no usage metadata. */
export function estimateAiTokens(input: Pick<AIGenerateInput, 'systemInstruction' | 'prompt' | 'history'>, outputText: string): number {
  let chars = (input.systemInstruction ?? '').length + (input.prompt ?? '').length;
  for (const turn of input.history ?? []) chars += turn.content.length;
  chars += outputText.length;
  return Math.max(1, Math.ceil(chars / ESTIMATE_CHARS_PER_TOKEN));
}

// ---------------------------------------------------------------------------
// Ledgers
// ---------------------------------------------------------------------------

interface DayLedger {
  total: number;
  byRoute: Record<string, number>;
}

/**
 * Per-process fallback ledger (dev/test, or DO binding missing). Module
 * singleton: every createAISpendLedger call in one isolate shares counters,
 * which is what makes the admin endpoint and the breaker agree in dev.
 */
const memoryLedgers = new Map<string, DayLedger>();

export class MemoryAISpendLedger implements AISpendLedger {
  constructor(private readonly now: () => number = Date.now) {}

  async record(tokens: number, route: string): Promise<void> {
    const day = utcDayKey(this.now());
    const ledger = memoryLedgers.get(day) ?? { total: 0, byRoute: {} };
    ledger.total += tokens;
    ledger.byRoute[route] = (ledger.byRoute[route] ?? 0) + tokens;
    memoryLedgers.set(day, ledger);
    // Trim retained days so a long-lived dev isolate cannot grow forever.
    if (memoryLedgers.size > LEDGER_RETENTION_DAYS * 2) {
      for (const key of memoryLedgers.keys()) {
        if (memoryLedgers.size <= LEDGER_RETENTION_DAYS) break;
        memoryLedgers.delete(key);
      }
    }
  }

  async snapshot(): Promise<AISpendState> {
    const day = utcDayKey(this.now());
    const ledger = memoryLedgers.get(day);
    return { day, used: ledger?.total ?? 0, byRoute: { ...(ledger?.byRoute ?? {}) } };
  }
}

/** Test hook: wipe the shared memory ledger. */
export function resetMemoryAISpendLedger(): void {
  memoryLedgers.clear();
}

interface SpendDoRecordResponse {
  day?: string;
  used?: number;
}

interface SpendDoSnapshotResponse {
  day?: string;
  used?: number;
  byRoute?: Record<string, number>;
}

/** Production ledger: the RateLimiterDO /spend route under id `ai-spend`. */
export class DoAISpendLedger implements AISpendLedger {
  private readonly namespace: RateLimitDoNamespace;

  constructor(namespace: RateLimitDoNamespace) {
    this.namespace = namespace;
  }

  private stub() {
    const id = this.namespace.idFromName('ai-spend');
    return this.namespace.get(id);
  }

  async record(tokens: number, route: string): Promise<void> {
    const res = await this.stub().fetch('https://ai-spend.do/spend', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tokens, route }),
    });
    if (!res.ok) {
      throw new Error(`ai-spend ledger record failed: DO transport ${res.status}`);
    }
  }

  async snapshot(): Promise<AISpendState> {
    const res = await this.stub().fetch('https://ai-spend.do/spend');
    if (!res.ok) {
      throw new Error(`ai-spend ledger snapshot failed: DO transport ${res.status}`);
    }
    const data = (await res.json()) as SpendDoSnapshotResponse;
    return {
      day: data.day ?? utcDayKey(Date.now()),
      used: typeof data.used === 'number' ? data.used : 0,
      byRoute: data.byRoute ?? {},
    };
  }
}

export function createAISpendLedger(env: Pick<Env, 'RATE_LIMIT_DO'>): AISpendLedger {
  const ns = env.RATE_LIMIT_DO as RateLimitDoNamespace | undefined;
  if (ns && typeof ns.idFromName === 'function' && typeof ns.get === 'function') {
    return new DoAISpendLedger(ns);
  }
  return new MemoryAISpendLedger();
}

// ---------------------------------------------------------------------------
// Breaker
// ---------------------------------------------------------------------------

/**
 * Wraps any AIProvider. Throws AIUnavailableError(AI_BUDGET_EXHAUSTED) once
 * the platform-wide daily token budget is exhausted; sets the `economy`
 * hint between softBudget and budget; records real (or estimated) usage
 * after every successful generation.
 */
export class AiSpendBreaker implements AIProvider {
  readonly name: string;
  private readonly inner: AIProvider;
  private readonly ledger: AISpendLedger;
  private readonly config: AISpendConfig;
  private readonly now: () => number;

  constructor(
    inner: AIProvider,
    ledger: AISpendLedger,
    config: AISpendConfig,
    now: () => number = Date.now
  ) {
    this.inner = inner;
    this.ledger = ledger;
    this.config = config;
    this.now = now;
    this.name = `${inner.name}+spend`;
  }

  /** Fail OPEN on ledger outages: cost guard, never an availability brake. */
  private async currentMode(): Promise<AISpendMode> {
    let state: AISpendState;
    try {
      state = await this.ledger.snapshot();
    } catch (err) {
      console.warn(
        '[ai-spend] ledger snapshot failed — breaker open (fail-open):',
        err instanceof Error ? err.message : String(err)
      );
      return 'normal';
    }
    return aiSpendModeFor(state.used, this.config);
  }

  private async invoke(
    method: 'generateStructured' | 'generateMultimodal',
    input: AIGenerateInput
  ): Promise<AIGenerateResult> {
    const mode = await this.currentMode();
    if (mode === 'exhausted') {
      // Constant, user-safe message (Charter 9.8: "a clear 'AI is busy'
      // message"). Routes already degrade gracefully on AIUnavailableError.
      throw new AIUnavailableError(AI_BUSY_MESSAGE, AI_BUDGET_EXHAUSTED_CODE);
    }

    const callInput: AIGenerateInput = mode === 'economy' ? { ...input, economy: true } : input;
    const result = await this.inner[method](callInput);

    const tokens = result.usageTokens ?? estimateAiTokens(callInput, result.text);
    const route = normalizeRouteTag(input.routeTag);
    try {
      await this.ledger.record(clampLedgerTokens(tokens), route);
    } catch (err) {
      console.warn(
        '[ai-spend] ledger record failed (spend undercounted):',
        err instanceof Error ? err.message : String(err)
      );
    }
    return result;
  }

  generateStructured(input: AIGenerateInput): Promise<AIGenerateResult> {
    return this.invoke('generateStructured', input);
  }

  generateMultimodal(input: AIGenerateInput): Promise<AIGenerateResult> {
    return this.invoke('generateMultimodal', input);
  }

  // Embeddings are un-metered (see module header) and pass through raw.
  generateEmbedding(text: string): Promise<number[] | null> {
    return this.inner.generateEmbedding
      ? this.inner.generateEmbedding(text)
      : Promise.resolve(null);
  }
}
