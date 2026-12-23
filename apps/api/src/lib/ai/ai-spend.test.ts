import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_BUDGET_EXHAUSTED_CODE,
  AI_BUSY_MESSAGE,
  AiSpendBreaker,
  MemoryAISpendLedger,
  clampLedgerTokens,
  estimateAiTokens,
  aiSpendModeFor,
  normalizeRouteTag,
  resetMemoryAISpendLedger,
  resolveAISpendConfig,
  utcDayKey,
} from './spend.js';
import { AIUnavailableError, GeminiProvider, type AIGenerateInput, type AIProvider, type AIGenerateResult } from './provider.js';
import { GOOGLE_AI_MODEL_FALLBACK_CHAIN } from './google-models.js';

// ---------------------------------------------------------------------------
// AI-04 (Charter 9.8): global daily AI-spend circuit breaker.
// Ladder contract: normal -> economy (cheapest model first) -> exhausted
// (constant AI-busy error). Ledger outage fails OPEN; record failures only
// warn. The breaker must be transparent in normal mode.
// ---------------------------------------------------------------------------

const DAY_STUB_MS = Date.UTC(2026, 11, 23, 10, 30, 0); // 2026-12-23T10:30Z

function stubProvider(
  result: Partial<AIGenerateResult> = {},
  fail?: Error
): { provider: AIProvider; calls: AIGenerateInput[] } {
  const calls: AIGenerateInput[] = [];
  const respond = async (input: AIGenerateInput): Promise<AIGenerateResult> => {
    calls.push(input);
    if (fail) throw fail;
    return { text: 'ok', functionCalls: [], model: 'stub-model', ...result };
  };
  const provider: AIProvider = {
    name: 'stub',
    generateStructured: respond,
    generateMultimodal: respond,
  };
  return { provider, calls };
}

const BASE_INPUT: AIGenerateInput = {
  systemInstruction: 'sys',
  prompt: 'hello',
  routeTag: 'platform-ai',
};

test('utcDayKey formats a UTC calendar day', () => {
  assert.equal(utcDayKey(Date.UTC(2026, 11, 23, 23, 59, 59)), '2026-12-23');
  assert.equal(utcDayKey(Date.UTC(2026, 11, 24, 0, 0, 0)), '2026-12-24');
});

test('resolveAISpendConfig: defaults, valid overrides, invalid ignored', () => {
  assert.deepEqual(resolveAISpendConfig({}), { budget: 2_000_000, softBudget: 1_600_000 });
  assert.deepEqual(resolveAISpendConfig({ AI_DAILY_TOKEN_BUDGET: '500000', AI_SPEND_SOFT_RATIO: '0.5' }), {
    budget: 500_000,
    softBudget: 250_000,
  });
  // Invalid values fall back to defaults: zero/negative/NaN budget, ratios
  // outside (0,1).
  assert.deepEqual(resolveAISpendConfig({ AI_DAILY_TOKEN_BUDGET: '0' }), { budget: 2_000_000, softBudget: 1_600_000 });
  assert.deepEqual(resolveAISpendConfig({ AI_DAILY_TOKEN_BUDGET: '-5' }), { budget: 2_000_000, softBudget: 1_600_000 });
  assert.deepEqual(resolveAISpendConfig({ AI_DAILY_TOKEN_BUDGET: 'abc' }), { budget: 2_000_000, softBudget: 1_600_000 });
  assert.deepEqual(resolveAISpendConfig({ AI_SPEND_SOFT_RATIO: '1' }), { budget: 2_000_000, softBudget: 1_600_000 });
  assert.deepEqual(resolveAISpendConfig({ AI_SPEND_SOFT_RATIO: '0' }), { budget: 2_000_000, softBudget: 1_600_000 });
  // Tiny budget: soft clamps below hard (softBudget < budget always).
  assert.deepEqual(resolveAISpendConfig({ AI_DAILY_TOKEN_BUDGET: '3', AI_SPEND_SOFT_RATIO: '0.8' }), {
    budget: 3,
    softBudget: 2,
  });
});

test('aiSpendModeFor walks the ladder', () => {
  const cfg = { budget: 1000, softBudget: 800 };
  assert.equal(aiSpendModeFor(0, cfg), 'normal');
  assert.equal(aiSpendModeFor(799, cfg), 'normal');
  assert.equal(aiSpendModeFor(800, cfg), 'economy');
  assert.equal(aiSpendModeFor(999, cfg), 'economy');
  assert.equal(aiSpendModeFor(1000, cfg), 'exhausted');
});

test('clampLedgerTokens rejects non-positive and caps absurd values', () => {
  assert.equal(clampLedgerTokens(NaN), 0);
  assert.equal(clampLedgerTokens(-1), 0);
  assert.equal(clampLedgerTokens(0), 0);
  assert.equal(clampLedgerTokens(12.9), 12);
  assert.equal(clampLedgerTokens(99_999_999), 10_000_000);
});

test('normalizeRouteTag: valid slugs kept, everything else unattributed', () => {
  assert.equal(normalizeRouteTag('Platform-AI'), 'platform-ai');
  assert.equal(normalizeRouteTag('store_chat'), 'store_chat');
  assert.equal(normalizeRouteTag(undefined), 'unattributed');
  assert.equal(normalizeRouteTag(''), 'unattributed');
  assert.equal(normalizeRouteTag('../etc/passwd'), 'unattributed');
  assert.equal(normalizeRouteTag('x'.repeat(64)), 'unattributed');
});

test('estimateAiTokens: 4 chars/token over system+prompt+history+output', () => {
  const n = estimateAiTokens(
    { systemInstruction: 'a'.repeat(100), prompt: 'b'.repeat(60), history: [{ role: 'user', content: 'c'.repeat(40) }] },
    'd'.repeat(200)
  );
  assert.equal(n, Math.ceil((100 + 60 + 40 + 200) / 4));
  assert.equal(estimateAiTokens({ systemInstruction: '', prompt: '' }, ''), 1);
});

test('MemoryAISpendLedger: accumulates, splits by route, resets on UTC day', async () => {
  resetMemoryAISpendLedger();
  let nowMs = DAY_STUB_MS;
  const ledger = new MemoryAISpendLedger(() => nowMs);

  await ledger.record(100, 'platform-ai');
  await ledger.record(50, 'store-chat');
  await ledger.record(25, 'platform-ai');

  let snap = await ledger.snapshot();
  assert.equal(snap.day, '2026-12-23');
  assert.equal(snap.used, 175);
  assert.deepEqual(snap.byRoute, { 'platform-ai': 125, 'store-chat': 50 });

  // Crossing midnight UTC starts a fresh ledger.
  nowMs = DAY_STUB_MS + 24 * 3600_000;
  snap = await ledger.snapshot();
  assert.equal(snap.day, '2026-12-24');
  assert.equal(snap.used, 0);
  assert.deepEqual(snap.byRoute, {});
  resetMemoryAISpendLedger();
});

test('breaker normal mode: transparent pass-through, usage recorded with route tag', async () => {
  resetMemoryAISpendLedger();
  const { provider, calls } = stubProvider({ usageTokens: 321, model: 'gemini-x' });
  const ledger = new MemoryAISpendLedger(() => DAY_STUB_MS);
  const breaker = new AiSpendBreaker(provider, ledger, { budget: 1000, softBudget: 800 }, () => DAY_STUB_MS);

  const res = await breaker.generateStructured(BASE_INPUT);
  assert.equal(res.text, 'ok');
  assert.equal(res.usageTokens, 321);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.economy, undefined, 'normal mode must not set the economy hint');

  const snap = await ledger.snapshot();
  assert.equal(snap.used, 321);
  assert.deepEqual(snap.byRoute, { 'platform-ai': 321 });
  resetMemoryAISpendLedger();
});

test('breaker records a size-based estimate when the provider omits usage', async () => {
  resetMemoryAISpendLedger();
  const { provider } = stubProvider({}); // no usageTokens
  const ledger = new MemoryAISpendLedger(() => DAY_STUB_MS);
  const breaker = new AiSpendBreaker(provider, ledger, { budget: 100_000, softBudget: 80_000 }, () => DAY_STUB_MS);

  await breaker.generateStructured({ systemInstruction: 's'.repeat(80), prompt: 'p'.repeat(40) });
  const snap = await ledger.snapshot();
  // 80 + 40 input chars + the stub's 2-char output => ceil(122 / 4).
  assert.equal(snap.used, 31);
  assert.equal(snap.byRoute['unattributed'], 31);
  resetMemoryAISpendLedger();
});

test('breaker economy mode: inner receives economy=true above the soft threshold', async () => {
  resetMemoryAISpendLedger();
  const { provider, calls } = stubProvider({ usageTokens: 10 });
  const ledger = new MemoryAISpendLedger(() => DAY_STUB_MS);
  await ledger.record(850, 'platform-ai'); // >= softBudget 800, < budget 1000
  const breaker = new AiSpendBreaker(provider, ledger, { budget: 1000, softBudget: 800 }, () => DAY_STUB_MS);

  await breaker.generateStructured(BASE_INPUT);
  assert.equal(calls[0]!.economy, true);
  resetMemoryAISpendLedger();
});

test('breaker exhausted mode: constant AI-busy error, inner never called', async () => {
  resetMemoryAISpendLedger();
  const { provider, calls } = stubProvider();
  const ledger = new MemoryAISpendLedger(() => DAY_STUB_MS);
  await ledger.record(1000, 'platform-ai');
  const breaker = new AiSpendBreaker(provider, ledger, { budget: 1000, softBudget: 800 }, () => DAY_STUB_MS);

  await assert.rejects(
    () => breaker.generateMultimodal(BASE_INPUT),
    (err: unknown) =>
      err instanceof AIUnavailableError &&
      err.code === AI_BUDGET_EXHAUSTED_CODE &&
      err.message === AI_BUSY_MESSAGE
  );
  assert.equal(calls.length, 0, 'exhausted budget must not reach the provider');
  resetMemoryAISpendLedger();
});

test('breaker fails OPEN when the ledger snapshot throws', async () => {
  const { provider, calls } = stubProvider({ usageTokens: 5 });
  const brokenLedger: { record(t: number, r: string): Promise<void>; snapshot(): Promise<never> } = {
    record: async () => {},
    snapshot: () => Promise.reject(new Error('DO unreachable')),
  };
  const breaker = new AiSpendBreaker(
    provider,
    brokenLedger as unknown as MemoryAISpendLedger,
    { budget: 1000, softBudget: 800 }
  );
  const res = await breaker.generateStructured(BASE_INPUT);
  assert.equal(res.text, 'ok', 'a ledger outage must never take AI down');
  assert.equal(calls.length, 1);
});

test('breaker swallows ledger record failures after a successful generation', async () => {
  const { provider } = stubProvider({ usageTokens: 5 });
  const brokenLedger = {
    record: () => Promise.reject(new Error('transport 503')),
    snapshot: async () => ({ day: '2026-12-23', used: 0, byRoute: {} }),
  };
  const breaker = new AiSpendBreaker(provider, brokenLedger as unknown as MemoryAISpendLedger, {
    budget: 1000,
    softBudget: 800,
  });
  const res = await breaker.generateStructured(BASE_INPUT);
  assert.equal(res.text, 'ok');
});

test('breaker passes embeddings through untouched (embeddings are un-metered)', async () => {
  resetMemoryAISpendLedger();
  let embedded: string | null = null;
  const inner: AIProvider = {
    name: 'stub',
    generateStructured: async () => ({ text: 'ok', functionCalls: [], model: 'stub' }),
    generateMultimodal: async () => ({ text: 'ok', functionCalls: [], model: 'stub' }),
    generateEmbedding: async (text: string) => {
      embedded = text;
      return [0.1, 0.2];
    },
  };
  const ledger = new MemoryAISpendLedger(() => DAY_STUB_MS);
  const breaker = new AiSpendBreaker(inner, ledger, { budget: 1000, softBudget: 800 }, () => DAY_STUB_MS);
  const vec = await breaker.generateEmbedding('semantic query');
  assert.deepEqual(vec, [0.1, 0.2]);
  assert.equal(embedded, 'semantic query');
  const snap = await ledger.snapshot();
  assert.equal(snap.used, 0, 'embedding calls must not touch the token ledger');
  resetMemoryAISpendLedger();
});

test('GeminiProvider economy hint tries the cheapest (last) chain model first', async () => {
  const models: string[] = [];
  const provider = new GeminiProvider(
    {
      GEMINI_API_KEY: 'test-key',
      GEMINI_MODEL: 'gemini-3.5-flash-lite',
    } as never,
    {
      generateContent: async (params: { model: string }) => {
        models.push(params.model);
        return { text: '{"reply":"hi"}', usage: { totalTokenCount: 42 } };
      },
    }
  );

  await provider.generateStructured({ systemInstruction: 's', prompt: 'p', responseSchema: {} as never });
  assert.equal(models[0], 'gemini-3.5-flash-lite', 'normal mode starts at the configured primary');

  models.length = 0;
  await provider.generateStructured({
    systemInstruction: 's',
    prompt: 'p',
    responseSchema: {} as never,
    economy: true,
  });
  const chain = ['gemini-3.5-flash-lite', ...GOOGLE_AI_MODEL_FALLBACK_CHAIN.filter((m) => m !== 'gemini-3.5-flash-lite')];
  assert.equal(models[0], chain[chain.length - 1], 'economy mode flips to the chain tail first');
  assert.equal(models[0], 'gemma-3-27b-it');
});
