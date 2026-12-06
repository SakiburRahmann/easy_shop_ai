import { GoogleGenAI, type FunctionDeclaration, type Schema } from '@google/genai';
import type { Env } from '../types.js';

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
}

export interface AIGenerateResult {
  text: string;
  functionCalls: Array<{ id?: string; name: string; args: Record<string, unknown> }>;
  model: string;
}

export interface AIProvider {
  readonly name: string;
  generateStructured(input: AIGenerateInput): Promise<AIGenerateResult>;
  generateMultimodal(input: AIGenerateInput): Promise<AIGenerateResult>;
  generateEmbedding?(text: string): Promise<number[] | null>;
}

const DEFAULT_MODEL = 'gemini-4-hydrogen';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class GeminiProvider implements AIProvider {
  readonly name = 'gemini';
  private readonly apiKey: string | undefined;
  private readonly model: string;
  private readonly workersAi?: Env['AI'];

  constructor(env: Env) {
    this.apiKey = env.GEMINI_API_KEY;
    this.model = env.GEMINI_MODEL || DEFAULT_MODEL;
    this.workersAi = env.AI;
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

  private async invoke(input: AIGenerateInput): Promise<AIGenerateResult> {
    const ai = this.getClient();

    const contents: Array<{
      role: 'user' | 'model';
      parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>;
    }> = [];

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
    userParts.push({ text: input.prompt });
    contents.push({ role: 'user', parts: userParts });

    const config: Record<string, unknown> = {
      systemInstruction: input.systemInstruction,
    };
    if (input.responseSchema) {
      config.responseMimeType = 'application/json';
      config.responseSchema = input.responseSchema;
    }
    if (input.tools && input.tools.length > 0) {
      config.tools = [{ functionDeclarations: input.tools }];
    }

    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: this.model,
          contents,
          config,
        });

        const calls = (response.functionCalls ?? []).map((fc) => ({
          id: fc.id,
          name: fc.name ?? '',
          args: (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, unknown>,
        }));

        return {
          text: (response.text ?? '').trim(),
          functionCalls: calls,
          model: this.model,
        };
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('FAILED_PRECONDITION') || msg.includes('API_KEY_INVALID') || msg.includes('403')) {
          throw new AIUnavailableError(
            'AI service is temporarily unavailable in this edge region. Please try again shortly.'
          );
        }
        if (attempt < 2 && (msg.includes('429') || msg.includes('503') || msg.includes('RESOURCE_EXHAUSTED'))) {
          await sleep(250 * Math.pow(2, attempt));
          continue;
        }
        break;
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
  // from many edge colos. When the binding exists, use it as fallback: the
  // text model handles structured generation, the vision model (llama-3.2
  // 11B) handles image queries (Platform AI visual search).
  if (!env.AI) return gemini;
  const workers = new WorkersAIProvider(env);
  const vision = new WorkersAIVisionProvider(env);
  return new ResilientAIProvider(gemini, workers, vision);
}

const DEFAULT_WORKERS_AI_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

/**
 * Cloudflare Workers AI provider (text-only). Used as the in-region
 * fallback when Gemini is unavailable (region-blocked, rate-limited, ...).
 * Workers AI chat models cannot call tools natively and cannot read
 * images, so `generateMultimodal` deliberately fails fast and callers
 * keep their existing keyword fallbacks for that case.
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

    const schemaNote =
      input.responseSchema && typeof input.responseSchema === 'object'
        ? `\n\nYou MUST reply with a single valid JSON object that matches this JSON schema exactly and nothing else (no markdown fences, no commentary):\n${JSON.stringify(
            input.responseSchema
          )}`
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
        return { text, functionCalls: [], model: this.model };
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

const DEFAULT_WORKERS_AI_VISION_MODEL = '@cf/meta/llama-3.2-11b-vision-instruct';

/**
 * Vision-capable Workers AI provider used as the in-region fallback for
 * image queries (Platform AI visual search). Gemini stays primary: when it
 * is reachable it handles images with higher quality. This provider keeps
 * the feature usable when Gemini is region-blocked, which is our production
 * reality today. Verified live on the account: the model correctly
 * described a generated test image via the binding input shape below.
 */
export class WorkersAIVisionProvider implements AIProvider {
  readonly name = 'workers-ai-vision';
  private readonly env: Env;

  constructor(env: Env) {
    this.env = env;
  }

  private get model(): string {
    return this.env.WORKERS_AI_VISION_MODEL || DEFAULT_WORKERS_AI_VISION_MODEL;
  }

  private binding(): NonNullable<Env['AI']> {
    if (!this.env.AI) {
      throw new AIUnavailableError('Workers AI binding is not configured');
    }
    return this.env.AI;
  }

  async generateMultimodal(input: AIGenerateInput): Promise<AIGenerateResult> {
    if (!input.imageBase64) {
      // No image in the request: the text provider is the right tool.
      return new WorkersAIProvider(this.env).generateStructured(input);
    }

    const binding = this.binding();
    const mimeType = input.imageMimeType || 'image/jpeg';
    const dataUri = `data:${mimeType};base64,${input.imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '')}`;

    const schemaNote = input.responseSchema
      ? `\n\nYou MUST reply with a single valid JSON object that matches this JSON schema exactly and nothing else (no markdown fences, no commentary):\n${JSON.stringify(input.responseSchema)}`
      : '\n\nYou MUST reply with a single valid JSON object and nothing else (no markdown fences, no commentary).';

    const content: Array<Record<string, unknown>> = [
      { type: 'text', text: `${input.systemInstruction}${schemaNote}\n\nUser request: ${input.prompt}` },
      { type: 'image_url', image_url: { url: dataUri } },
    ];
    const messages: Array<Record<string, unknown>> = [];
    for (const turn of (input.history ?? []).slice(-6)) {
      messages.push({ role: turn.role === 'assistant' ? 'assistant' : 'user', content: turn.content });
    }
    messages.push({ role: 'user', content });

    let lastErr: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = (await binding.run(this.model, {
          messages,
          max_tokens: 1024,
          temperature: 0.2,
        })) as WorkersAiChatResponse;

        const rawText = extractResponseText(result);
        if (!rawText) {
          throw new AIUnavailableError('Workers AI vision returned an empty response');
        }
        const text = extractJsonText(rawText) ?? rawText.trim();
        if (!text) {
          throw new AIUnavailableError('Workers AI vision returned no usable JSON payload');
        }
        return { text, functionCalls: [], model: this.model };
      } catch (err) {
        lastErr = err;
        if (err instanceof AIUnavailableError && attempt < 1) continue;
        break;
      }
    }

    throw new AIUnavailableError(
      lastErr instanceof Error ? lastErr.message : 'Workers AI vision request failed'
    );
  }

  generateStructured(input: AIGenerateInput): Promise<AIGenerateResult> {
    // Vision model can answer text-only prompts too, but the text provider
    // is stronger at structured planning — delegate.
    return new WorkersAIProvider(this.env).generateStructured(input);
  }

  async generateEmbedding(text: string): Promise<number[] | null> {
    return new WorkersAIProvider(this.env).generateEmbedding(text);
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
  private readonly visionFallback: AIProvider;

  constructor(primary: AIProvider, fallback: AIProvider, visionFallback?: AIProvider) {
    this.primary = primary;
    this.fallback = fallback;
    this.visionFallback = visionFallback ?? fallback;
    this.name = `${primary.name}+${this.visionFallback === fallback ? fallback.name : `${fallback.name}+${visionFallback?.name}`}`;
  }

  private async withFallback<T>(
    op: (provider: AIProvider) => Promise<T>,
    fallback: AIProvider = this.fallback
  ): Promise<T> {
    try {
      return await op(this.primary);
    } catch (err) {
      if (err instanceof AIUnavailableError) {
        try {
          return await op(fallback);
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

  generateMultimodal(input: AIGenerateInput): Promise<AIGenerateResult> {
    // Image-less calls route through the structured path (the Platform AI
    // route calls generateMultimodal for every request). With an image
    // attached, fall back to the vision-capable Workers AI model so visual
    // search keeps working while Gemini is region-blocked.
    if (!input.imageBase64) return this.generateStructured(input);
    return this.withFallback((p) => p.generateMultimodal(input), this.visionFallback);
  }

  generateEmbedding(text: string): Promise<number[] | null> {
    return this.withFallback((p) =>
      p.generateEmbedding ? p.generateEmbedding(text) : Promise.resolve(null)
    );
  }
}
