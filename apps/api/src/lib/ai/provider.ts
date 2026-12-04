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
      const result = await this.workersAi.run('@cf/baai/bge-m3', { text: [text] });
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
  return new GeminiProvider(env);
}
