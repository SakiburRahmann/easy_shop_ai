import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AIUnavailableError,
  ResilientAIProvider,
  WorkersAIProvider,
  extractJsonText,
  extractResponseText,
} from './provider.js';
import type { AIProvider, AIGenerateInput } from './provider.js';
import { cleanSearchQuery } from './match.js';
import type { Env } from '../types.js';

function makeInput(overrides: Partial<AIGenerateInput> = {}): AIGenerateInput {
  return { systemInstruction: 'sys', prompt: 'hello', ...overrides };
}

function fakeProvider(
  impl: (input: AIGenerateInput) => Promise<{ text: string; functionCalls: [] ; model: string }>,
  name = 'fake'
): AIProvider {
  return {
    name,
    generateStructured: impl,
    generateMultimodal: impl,
  };
}

test('extractJsonText strips markdown fences and surrounding prose', () => {
  assert.equal(extractJsonText('{"reply":"hi"}'), '{"reply":"hi"}');
  assert.equal(extractJsonText('```json\n{"reply":"hi"}\n```'), '{"reply":"hi"}');
  assert.equal(extractJsonText('Sure! Here it is: {"reply":"hi"} hope that helps'), '{"reply":"hi"}');
  assert.equal(extractJsonText('[{"op":"update_theme"}]'), '[{"op":"update_theme"}]');
  assert.equal(extractJsonText('no json here'), null);
  assert.equal(extractJsonText(''), null);
});

test('extractResponseText handles string responses and OpenAI-style completions', () => {
  // small models: plain string
  assert.equal(extractResponseText({ response: '{"reply":"hi"}' }), '{"reply":"hi"}');
  // llama-3.3-70b: full OpenAI-style completion
  assert.equal(
    extractResponseText({ choices: [{ message: { content: '{"reply":"hi"}' } }] }),
    '{"reply":"hi"}'
  );
  // llama-3.3-70b also pre-parses JSON replies into `response`
  assert.equal(extractResponseText({ response: { reply: 'hi' } }), '{"reply":"hi"}');
  assert.equal(extractResponseText(null), null);
  assert.equal(extractResponseText({}), null);
});

test('WorkersAIProvider parses OpenAI-style binding responses (llama-3.3-70b)', async () => {
  const env = {
    AI: {
      run: async () => ({
        id: 'chatcmpl-1',
        object: 'chat.completion',
        model: '@cf/meta/llama-3.3-70b-instruct-sd',
        choices: [{ index: 0, message: { role: 'assistant', content: '{"reply":"Here you go"}' } }],
        usage: { total_tokens: 64 },
        response: { reply: 'Here you go' },
        tool_calls: [],
      }),
    },
  } as unknown as Env;

  const provider = new WorkersAIProvider(env);
  const res = await provider.generateStructured(makeInput());
  assert.equal(res.text, '{"reply":"Here you go"}');
  assert.equal(res.functionCalls.length, 0);
});

test('WorkersAIProvider parses JSON responses from the AI binding', async () => {
  const calls: Array<{ model: string; input: Record<string, unknown> }> = [];
  const env = {
    AI: {
      run: async (model: string, input: Record<string, unknown>) => {
        calls.push({ model, input });
        return { response: '```json\n{"reply":"Here you go"}\n```' };
      },
    },
  } as unknown as Env;

  const provider = new WorkersAIProvider(env);
  const res = await provider.generateStructured(makeInput());
  assert.equal(res.text, '{"reply":"Here you go"}');
  assert.equal(res.functionCalls.length, 0);
  assert.equal(calls.length, 1);
  const firstCall = calls[0];
  assert.ok(firstCall, 'expected exactly one AI binding call');
  assert.match(firstCall.model, /llama/);
  const messages = firstCall.input.messages as Array<{ role: string; content: string }>;
  const lastMsg = messages[messages.length - 1];
  const firstMsg = messages[0];
  assert.ok(lastMsg && firstMsg, 'expected user + system messages');
  assert.equal(lastMsg.role, 'user');
  assert.ok(firstMsg.content.includes('JSON'));
});

test('WorkersAIProvider throws AIUnavailableError without binding', async () => {
  const provider = new WorkersAIProvider({} as Env);
  await assert.rejects(
    () => provider.generateStructured(makeInput()),
    (err: unknown) => err instanceof AIUnavailableError
  );
});

test('ResilientAIProvider falls back when the primary is unavailable', async () => {
  const primary = fakeProvider(async () => {
    throw new AIUnavailableError('region blocked');
  }, 'primary');
  const fallback = fakeProvider(async () => ({ text: '{"ok":true}', functionCalls: [], model: 'fb' }), 'fallback');
  const resilient = new ResilientAIProvider(primary, fallback);
  const res = await resilient.generateStructured(makeInput());
  assert.equal(res.text, '{"ok":true}');
  assert.equal(resilient.name, 'primary+fallback');
});

test('ResilientAIProvider rethrows primary error when both providers fail', async () => {
  const primary = fakeProvider(async () => {
    throw new AIUnavailableError('region blocked');
  }, 'primary');
  const fallback = fakeProvider(async () => {
    throw new AIUnavailableError('workers ai down');
  }, 'fallback');
  const resilient = new ResilientAIProvider(primary, fallback);
  await assert.rejects(
    () => resilient.generateStructured(makeInput()),
    (err: unknown) => err instanceof AIUnavailableError && err.message === 'region blocked'
  );
});

test('ResilientAIProvider passes non-availability errors through unchanged', async () => {
  const primary = fakeProvider(async () => {
    throw new Error('BUG: bad state');
  }, 'primary');
  const fallback = fakeProvider(async () => ({ text: '{}', functionCalls: [], model: 'fb' }), 'fallback');
  const resilient = new ResilientAIProvider(primary, fallback);
  await assert.rejects(() => resilient.generateStructured(makeInput()), /bad state/);
});

test('cleanSearchQuery strips natural-language noise from requests', () => {
  assert.equal(cleanSearchQuery('I want to buy a red t-shirt under $50'), 'red t-shirt $50');
  assert.equal(cleanSearchQuery('show me stores selling audio gear'), 'stores selling audio gear');
  assert.equal(cleanSearchQuery('compare running shoes'), 'compare running shoes');
  // Falls back to the original when everything is a stop word.
  assert.equal(cleanSearchQuery('can you help me?'), 'can you help me?');
});

test('ResilientAIProvider routes image-less multimodal calls through the structured path', async () => {
  const calls: string[] = [];
  const primary = fakeProvider(async () => {
    calls.push('primary-multimodal');
    throw new AIUnavailableError('region blocked');
  }, 'primary');
  const fallback = fakeProvider(async () => {
    calls.push('fallback-structured');
    return { text: '{"reply":"ok"}', functionCalls: [], model: 'fb' };
  }, 'fallback');
  const resilient = new ResilientAIProvider(primary, fallback);

  // No image: must engage the structured path so the fallback can serve the
  // request (Workers AI cannot read images, but text needs no vision).
  const res = await resilient.generateMultimodal(makeInput());
  assert.equal(res.text, '{"reply":"ok"}');
  assert.deepEqual(calls, ['primary-multimodal', 'fallback-structured']);

  // With an image: keep the real multimodal contract (fallback fail-fasts).
  const imageFallback: AIProvider = {
    name: 'image-fallback',
    generateStructured: async () => ({ text: '{"reply":"ok"}', functionCalls: [], model: 'fb' }),
    generateMultimodal: async () => {
      throw new AIUnavailableError('Workers AI fallback does not support image input');
    },
  };
  const resilientImage = new ResilientAIProvider(primary, imageFallback);
  calls.length = 0;
  await assert.rejects(
    () => resilientImage.generateMultimodal(makeInput({ imageBase64: 'aGk=', imageMimeType: 'image/png' })),
    (err: unknown) => err instanceof AIUnavailableError
  );
  assert.deepEqual(calls, ['primary-multimodal']);
});

test('WorkersAIProvider.captionImage describes a photo via the vision binding', async () => {
  const calls: Array<{ model: string; input: Record<string, unknown> }> = [];
  const provider = new WorkersAIProvider({
    AI: {
      run: async (model: string, input: Record<string, unknown>) => {
        calls.push({ model, input });
        return { response: '  A red suede running shoe with white soles.  ' };
      },
    },
  } as unknown as Env);

  const caption = await provider.captionImage('aGk=', 'image/png');
  assert.equal(caption, 'A red suede running shoe with white soles.');
  assert.equal(calls.length, 1);
  assert.match(calls[0]!.model, /llama-3\.2-11b-vision-instruct/);
  const content = (calls[0]!.input.messages as Array<{ content: Array<{ type: string }> }>)[0]!.content;
  assert.deepEqual(content.map((c) => c.type), ['text', 'image_url']);
});

test('captionImage degrades to null when the binding fails (keyword fallback kept)', async () => {
  const provider = new WorkersAIProvider({
    AI: {
      run: async () => {
        throw new Error('vision model down');
      },
    },
  } as unknown as Env);
  assert.equal(await provider.captionImage('aGk='), null);
  assert.equal(await provider.captionImage('aGk='), null);
  const noBinding = new WorkersAIProvider({} as unknown as Env);
  assert.equal(await noBinding.captionImage('aGk='), null);
});

test('image search flows through caption -> structured text path when Gemini is unavailable', async () => {
  const structuredInputs: Array<{ messages?: Array<{ role: string; content: string }> }> = [];
  const fallbackEnv = {
    AI: {
      run: async (model: string, input: Record<string, unknown>) => {
        if (model.includes('vision')) {
          return { response: 'A bright red cotton t-shirt on a hanger.' };
        }
        structuredInputs.push(input as { messages?: Array<{ role: string; content: string }> });
        return {
          choices: [{ message: { content: '{"reply":"Found red t-shirts","searchQuery":"red t-shirt"}' } }],
        };
      },
    },
  };
  const primary = fakeProvider(async () => {
    throw new AIUnavailableError('region blocked');
  }, 'primary');
  const resilient = new ResilientAIProvider(primary, new WorkersAIProvider(fallbackEnv as unknown as Env));

  const res = await resilient.generateMultimodal(makeInput({ imageBase64: 'aGk=', imageMimeType: 'image/png' }));
  assert.match(res.text, /Found red t-shirts/);
  assert.equal(structuredInputs.length, 1);
  const lastMessage = structuredInputs[0]!.messages?.at(-1)?.content ?? '';
  assert.match(lastMessage, /Vision description of the photo: "A bright red cotton t-shirt/);
  assert.match(lastMessage, /product photo/);
});

test('image search without a capable fallback rethrows the primary error', async () => {
  const primary = fakeProvider(async () => {
    throw new AIUnavailableError('region blocked');
  }, 'primary');
  const resilient = new ResilientAIProvider(
    primary,
    fakeProvider(async () => ({ text: '{}', functionCalls: [], model: 'fb' }), 'fallback')
  );
  await assert.rejects(
    () => resilient.generateMultimodal(makeInput({ imageBase64: 'aGk=' })),
    (err: unknown) => err instanceof AIUnavailableError && err.message === 'region blocked'
  );
});
