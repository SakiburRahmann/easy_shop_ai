import { GoogleGenAI, type FunctionDeclaration, type Schema } from '@google/genai';
import type { Env } from '../types.js';
import {
  GoogleModelCooldownTracker,
  buildGoogleGeneratePayload,
  buildGoogleModelChain,
  classifyGoogleApiError,
  cooldownMsForGoogleError,
  schemaShapeInstruction,
} from './google-models.js';
import { AiSpendBreaker, createAISpendLedger, resolveAISpendConfig } from './spend.js';

export class AIUnavailableError extends Error {
  readonly code: string;

  constructor(message: string, code = 'AI_UNAVAILABLE') {
    super(message);
    this.name = 'AIUnavailableError';
    this.code = code;
  }
}

export interface AIGenerateInput {
  systemInstruction: string;
  prompt: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  imageBase64?: string;
  imageMimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  responseSchema?: Schema;
  tools?: FunctionDeclaration[];
  /** Short slug for spend-ledger attribution ('platform-ai' | 'store-chat' | 'seller-ai'). */
  routeTag?: string;
  /**
   * Internal hint set by the AI-spend breaker (lib/ai/spend.ts) when the
   * platform-wide daily token spend crosses the soft threshold: prefer the
   * cheapest capable model first. Routes never set this themselves.
   */
  economy?: boolean;
}

export interface AIGenerateResult {
  text: string;
  functionCalls: Array<{ id?: string; name: string; args: Record<string, unknown> }>;
  model: string;
  /** Actual billed tokens when the provider reports usage metadata. */
  usageTokens?: number;
}

export interface AIProvider {
  readonly name: string;
  generateStructured(input: AIGenerateInput): Promise<AIGenerateResult>;
  generateMultimodal(input: AIGenerateInput): Promise<AIGenerateResult>;
  generateEmbedding?(text: string): Promise<number[] | null>;
}

export interface GeminiProviderOptions {
  cooldownTracker?: GoogleModelCooldownTracker;
  generateContent?: (params: {
    model: string;
    contents: unknown;
    config: Record<string, unknown>;
  }) => Promise<{
    text?: string;
    functionCalls?: Array<{ id?: string; name?: string; args?: unknown }>;
    usage?: { totalTokenCount?: number };
  }>;
}

const defaultGoogleCooldownTracker = new GoogleModelCooldownTracker();

export class GeminiProvider implements AIProvider {
  readonly name = 'gemini';
  private readonly apiKey: string | undefined;
  private readonly modelChain: string[];
  private readonly workersAi?: Env['AI'];
  private readonly cooldownTracker: GoogleModelCooldownTracker;
  private readonly generateContentFn?: GeminiProviderOptions['generateContent'];

  constructor(env: Env, options: GeminiProviderOptions = {}) {
    this.apiKey = env.GEMINI_API_KEY;
    this.modelChain = buildGoogleModelChain(env.GEMINI_MODEL, env.GEMINI_FALLBACK_MODELS);
    this.workersAi = env.AI;
    this.cooldownTracker = options.cooldownTracker ?? defaultGoogleCooldownTracker;
    this.generateContentFn = options.generateContent;
  }

  private getClient(): GoogleGenAI {
    if (!this.apiKey) {
      throw new AIUnavailableError('AI assistant is temporarily unavailable (missing API key)');
    }
    return new GoogleGenAI({
      apiKey: this.apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  async generateStructured(input: AIGenerateInput): Promise<AIGenerateResult> {
    return this.invoke(input);
  }

  async generateMultimodal(input: AIGenerateInput): Promise<AIGenerateResult> {
    return this.invoke(input);
  }

  async generateEmbedding(text: string): Promise<number[] | null> {
    if (!this.workersAi) return null;
    try {
      const result = (await this.workersAi.run('@cf/baai/bge-m3', { text: [text] })) as {
        data?: number[][];
      };
      const vec = result.data?.[0];
      return Array.isArray(vec) ? vec : null;
    } catch {
      return null;
    }
  }

  private async callModel(
    ai: GoogleGenAI | null,
    model: string,
    input: AIGenerateInput,
    forceInlineSystem = false
  ): Promise<AIGenerateResult> {
    const payload = buildGoogleGeneratePayload(model, input, { forceInlineSystem });
    const response = this.generateContentFn
      ? await this.generateContentFn({
          model,
          contents: payload.contents,
          config: payload.config,
        })
      : await ai!.models.generateContent({
          model,
          contents: payload.contents,
          config: payload.config,
        });

    const calls = (response.functionCalls ?? []).map((fc) => ({
      id: fc.id,
      name: fc.name ?? '',
      args: (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, unknown>,
    }));

    const rawText = (response.text ?? '').trim();
    const cleanedText =
      input.responseSchema && rawText
        ? (extractJsonText(rawText) ?? rawText)
        : rawText;

    // Token usage for the spend ledger (AI-04): the real SDK response
    // carries `usageMetadata.totalTokenCount`; the injectable test/config
    // path exposes the same number as `usage.totalTokenCount`. Accept both.
    const usageShape = response as {
      usage?: { totalTokenCount?: number };
      usageMetadata?: { totalTokenCount?: number };
    };
    const reportedUsage = usageShape.usage?.totalTokenCount ?? usageShape.usageMetadata?.totalTokenCount;
    const usageTokens =
      typeof reportedUsage === 'number' && Number.isFinite(reportedUsage) && reportedUsage > 0
        ? Math.round(reportedUsage)
        : undefined;

    return {
      text: cleanedText,
      functionCalls: calls,
      model,
      ...(usageTokens !== undefined ? { usageTokens } : {}),
    };
  }

  private async invoke(input: AIGenerateInput): Promise<AIGenerateResult> {
    const ai = this.generateContentFn ? null : this.getClient();
    const picked = this.cooldownTracker.pickCandidates(this.modelChain);
    // Economy hint (AI-spend breaker): try the LAST (cheapest configured)
    // model first, then fall through the rest in normal order so quality
    // recovers if the cheap model fails. Cooldown state still applies.
    const candidates =
      input.economy && picked.length > 1
        ? [picked[picked.length - 1]!, ...picked.slice(0, -1)]
        : picked;

    let lastErr: unknown;
    for (const model of candidates) {
      try {
        return await this.callModel(ai, model, input, false);
      } catch (err) {
        const kind = classifyGoogleApiError(err);

        // Edge region blocks and invalid API keys fail across all Google AI Studio models;
        // abort immediately so ResilientAIProvider switches cleanly to Workers AI.
        if (kind === 'global_unavailable') {
          throw new AIUnavailableError(
            'AI service is temporarily unavailable in this edge region. Please try again shortly.'
          );
        }

        // If a model rejects native systemInstruction or JSON mode, retry once with inline prompts.
        if (kind === 'unsupported_feature') {
          try {
            return await this.callModel(ai, model, input, true);
          } catch (retryErr) {
            lastErr = retryErr;
            const retryKind = classifyGoogleApiError(retryErr);
            if (retryKind === 'global_unavailable') {
              throw new AIUnavailableError(
                'AI service is temporarily unavailable in this edge region. Please try again shortly.'
              );
            }
            this.cooldownTracker.markFailed(model, cooldownMsForGoogleError(retryKind));
            continue;
          }
        }

        lastErr = err;
        this.cooldownTracker.markFailed(model, cooldownMsForGoogleError(kind));
      }
    }

    throw new AIUnavailableError(
      lastErr instanceof Error ? lastErr.message : 'AI provider request failed'
    );
  }
}

export function createAIProvider(env: Env): AIProvider {
  const gemini = new GeminiProvider(env);
  // Workers AI runs inside Cloudflare's network, so it is immune to the
  // Google "User location is not supported" region block that hits Gemini
  // from many edge colos. When the binding exists, use it as fallback.
  const workers = env.AI ? new WorkersAIProvider(env) : null;
  const inner: AIProvider = workers ? new ResilientAIProvider(gemini, workers) : gemini;
  // AI-04 (project 9.8): the global daily spend breaker wraps EVERY provider
  // composition — normal -> economy (lighter model first) -> exhausted
  // (constant AI-busy error). Ledger is DO-backed in production,
  // per-process memory in dev/test; a ledger outage fails OPEN.
  return new AiSpendBreaker(
    inner,
    createAISpendLedger(env),
    resolveAISpendConfig(env)
  );
}

const DEFAULT_WORKERS_AI_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const VISION_MODEL = '@cf/meta/llama-3.2-11b-vision-instruct';

/**
 * Cloudflare Workers AI provider. Used as the in-region fallback when Gemini
 * is unavailable (region-blocked, rate-limited, ...). Workers AI chat models
 * cannot call tools natively, so tool calls flow through prompt instructions
 * and `generateMultimodal` fails fast — but `captionImage` lets the resilient
 * wrapper serve image search by describing the photo first (see
 * ResilientAIProvider.generateMultimodal).
 */
export class WorkersAIProvider implements AIProvider {
  readonly name = 'workers-ai';
  private readonly env: Env;

  constructor(env: Env) {
    this.env = env;
  }

  private get model(): string {
    return this.env.WORKERS_AI_MODEL || DEFAULT_WORKERS_AI_MODEL;
  }

  private binding(): NonNullable<Env['AI']> {
    if (!this.env.AI) {
      throw new AIUnavailableError('Workers AI binding is not configured');
    }
    return this.env.AI;
  }

  async generateStructured(input: AIGenerateInput): Promise<AIGenerateResult> {
    const binding = this.binding();
    // (input.economy is accepted for interface parity — Workers AI is already
    // the light model, there is nothing to demote.)

    // Schema instruction shows the ANSWER shape (a concrete example derived
    // from the schema), never the raw schema JSON: at temperature 0.2 the
    // fallback model sometimes completes a pasted schema TEMPLATE verbatim
    // ({"type":"OBJECT","properties":{"reply":"<grounded answer>"},...}) — the
    // content is correct but the wrapper defeats parseStructuredAiJson's reply
    // extraction (maintainer production RCA 2026-12-10, soniclabs-audio
    // [price-grounding]). Mimicking an example that IS the answer shape yields
    // a usable object directly.
    const schemaNote =
      input.responseSchema && typeof input.responseSchema === 'object'
        ? schemaShapeInstruction(input.responseSchema)
        : '\n\nYou MUST reply with a single valid JSON object and nothing else (no markdown fences, no commentary).';

    const toolNote = input.tools?.length
      ? `\n\nIf calling a tool is the best next step, reply with {"functionCalls":[{"name":"<tool name>","args":{...}}]} using ONLY these tools: ${input.tools
          .map((t) => t.name)
          .join(', ')}. Otherwise reply with {"reply":"<your answer>"}.`
      : '';

    const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      { role: 'system', content: `${input.systemInstruction}${schemaNote}${toolNote}` },
    ];
    for (const turn of (input.history ?? []).slice(-12)) {
      messages.push({ role: turn.role === 'assistant' ? 'assistant' : 'user', content: turn.content });
    }
    messages.push({ role: 'user', content: input.prompt });

    let lastErr: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = (await binding.run(this.model, {
          messages,
          max_tokens: 2048,
          temperature: 0.2,
        })) as WorkersAiChatResponse;

        const rawText = extractResponseText(result);
        if (!rawText) {
          throw new AIUnavailableError('Workers AI returned an empty response');
        }
        const text = extractJsonText(rawText) ?? rawText.trim();
        if (!text) {
          throw new AIUnavailableError('Workers AI returned no usable JSON payload');
        }
        const usage = result.usage;
        const usageTokens =
          usage &&
          typeof usage.prompt_tokens === 'number' &&
          typeof usage.completion_tokens === 'number' &&
          usage.prompt_tokens + usage.completion_tokens > 0
            ? usage.prompt_tokens + usage.completion_tokens
            : undefined;
        return {
          text,
          functionCalls: [],
          model: this.model,
          ...(usageTokens !== undefined ? { usageTokens } : {}),
        };
      } catch (err) {
        lastErr = err;
        if (err instanceof AIUnavailableError && attempt < 1) continue;
        break;
      }
    }

    throw new AIUnavailableError(
      lastErr instanceof Error ? lastErr.message : 'Workers AI request failed'
    );
  }

  async generateMultimodal(): Promise<AIGenerateResult> {
    throw new AIUnavailableError('Workers AI fallback does not support image input');
  }

  /**
   * Describe a shopper-uploaded product photo with the Workers AI vision
   * model, so a Gemini region block does not kill multimodal image search:
   * the caption flows through the structured text path instead. Best-effort —
   * null keeps the caller's keyword fallback; never throws.
   *
   * NOTE: llama-3.2-11b-vision-instruct requires a one-time account-level
   * Community License acceptance ("agree") before the first call; it is
   * already accepted on this account.
   */
  async captionImage(
    imageBase64: string,
    mimeType: AIGenerateInput['imageMimeType'] = 'image/jpeg'
  ): Promise<string | null> {
    try {
      const cleaned = imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
      const result = (await this.binding().run(VISION_MODEL, {
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'Describe the product in this photo in one sentence: its item type, colors, materials and notable features. Be concrete and searchable.',
              },
              { type: 'image_url', image_url: { url: `data:${mimeType};base64,${cleaned}` } },
            ],
          },
        ],
        max_tokens: 120,
      })) as WorkersAiChatResponse;
      const text = extractResponseText(result);
      return text ? text.trim().slice(0, 400) : null;
    } catch {
      return null;
    }
  }

  async generateEmbedding(text: string): Promise<number[] | null> {
    try {
      const result = (await this.binding().run('@cf/baai/bge-m3', {
        text: [text],
      })) as { data?: number[][] };
      const vec = result?.data?.[0];
      return Array.isArray(vec) ? vec : null;
    } catch {
      return null;
    }
  }
}

/**
 * Response shapes seen from Workers AI chat models via the binding: some
 * models return `{ response: "<text>" }`, while llama-3.3-70b returns the
 * full OpenAI-style completion (`choices[0].message.content`) plus a
 * pre-parsed JSON object in `response` when the model replies with pure
 * JSON. Handle all of them.
 */
interface WorkersAiChatResponse {
  response?: unknown;
  choices?: Array<{ message?: { content?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export function extractResponseText(result: WorkersAiChatResponse | null | undefined): string | null {
  if (!result) return null;
  const content = result.choices?.[0]?.message?.content;
  if (typeof content === 'string' && content.trim()) return content;
  if (typeof result.response === 'string' && result.response.trim()) return result.response;
  if (result.response && typeof result.response === 'object') {
    // Workers AI parsed the model's JSON reply into an object.
    return JSON.stringify(result.response);
  }
  return null;
}

/**
 * Strip markdown fences / leading prose and return the JSON payload text
 * if the model output contains one, otherwise null.
 */
export function extractJsonText(raw: string): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced?.[1] ?? trimmed).trim();
  const start = candidate.search(/[[{]/);
  if (start === -1) return null;
  const openChar = candidate[start];
  if (!openChar) return null;
  const closeChar = openChar === '{' ? '}' : ']';
  const end = candidate.lastIndexOf(closeChar);
  if (end <= start) return null;
  return candidate.slice(start, end + 1).trim();
}

/**
 * Primary-first provider wrapper: try Gemini, fall back to Workers AI when
 * the primary raises AIUnavailableError (region block, missing key,
 * outage). Non-availability errors are rethrown unchanged.
 */
export class ResilientAIProvider implements AIProvider {
  readonly name: string;
  private readonly primary: AIProvider;
  private readonly fallback: AIProvider;

  constructor(primary: AIProvider, fallback: AIProvider) {
    this.primary = primary;
    this.fallback = fallback;
    this.name = `${primary.name}+${fallback.name}`;
  }

  private async withFallback<T>(op: (provider: AIProvider) => Promise<T>): Promise<T> {
    try {
      return await op(this.primary);
    } catch (err) {
      if (err instanceof AIUnavailableError) {
        try {
          return await op(this.fallback);
        } catch {
          // Both providers failed: surface the primary error (it is the
          // one callers' copy/telemetry is written against).
          throw err;
        }
      }
      throw err;
    }
  }

  generateStructured(input: AIGenerateInput): Promise<AIGenerateResult> {
    return this.withFallback((p) => p.generateStructured(input));
  }

  async generateMultimodal(input: AIGenerateInput): Promise<AIGenerateResult> {
    // The Workers AI fallback cannot read images directly, and the Platform AI
    // route calls generateMultimodal for every request — including text-only
    // ones. Routing image-less calls through the structured path is what makes
    // the region-block fallback actually engage for the common case.
    if (!input.imageBase64) return this.generateStructured(input);

    // With a photo attached, Gemini (region-blocked from several edge colos)
    // failing used to mean the keyword fallback. The vision model on the
    // Workers AI binding describes the photo instead, and the caption flows
    // through the structured text path — same catalog-match actions, no new
    // route or client code.
    const captionProvider = this.fallback instanceof WorkersAIProvider ? this.fallback : null;
    try {
      return await this.primary.generateMultimodal(input);
    } catch (err) {
      if (err instanceof AIUnavailableError && captionProvider) {
        const caption = await captionProvider.captionImage(input.imageBase64, input.imageMimeType);
        if (caption) {
          return this.generateStructured({
            ...input,
            imageBase64: undefined,
            imageMimeType: undefined,
            prompt: `${input.prompt}\n\n[The shopper uploaded a product photo. Vision description of the photo: "${caption}". Find and navigate to products matching the pictured item.]`,
          });
        }
      }
      throw err;
    }
  }

  generateEmbedding(text: string): Promise<number[] | null> {
    return this.withFallback((p) =>
      p.generateEmbedding ? p.generateEmbedding(text) : Promise.resolve(null)
    );
  }
}
