import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AIUnavailableError,
  ResilientAIProvider,
  WorkersAIProvider,
  WorkersAIVisionProvider,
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

test('ResilientAIProvider routes image queries to the vision fallback', async () => {
  const calls: string[] = [];
  const primary: AIProvider = {
    name: 'primary',
    generateStructured: async () => {
      calls.push('primary-structured');
      return { text: '{}', functionCalls: [], model: 'p' };
    },
    generateMultimodal: async () => {
      calls.push('primary-multimodal');
      throw new AIUnavailableError('region blocked');
    },
  };
  const textFallback: AIProvider = {
    name: 'text-fb',
    generateStructured: async () => {
      calls.push('text-fb-structured');
      return { text: '{}', functionCalls: [], model: 't' };
    },
    generateMultimodal: async () => {
      calls.push('text-fb-multimodal-should-not-run');
      throw new AIUnavailableError('no images here');
    },
  };
  const visionFallback: AIProvider = {
    name: 'vision-fb',
    generateStructured: async () => {
      throw new Error('should not be called');
    },
    generateMultimodal: async () => {
      calls.push('vision-fb-multimodal');
      return { text: '{"matchedProductIds":[]}', functionCalls: [], model: 'v' };
    },
  };
  const resilient = new ResilientAIProvider(primary, textFallback, visionFallback);

  const imgInput = makeInput({ imageBase64: 'aGVsbG8=', imageMimeType: 'image/jpeg' });
  const res = await resilient.generateMultimodal(imgInput);
  assert.equal(res.text, '{"matchedProductIds":[]}');
  assert.deepEqual(calls, ['primary-multimodal', 'vision-fb-multimodal']);

  const textRes = await resilient.generateMultimodal(makeInput());
  assert.equal(textRes.text, '{}');
  assert.deepEqual(calls, ['primary-multimodal', 'vision-fb-multimodal', 'primary-structured']);
  assert.equal(resilient.name, 'primary+text-fb+vision-fb');
});

test('WorkersAIVisionProvider builds data-URI image messages and parses JSON', async () => {
  const seen: Array<{ model: string; messages: Array<Record<string, unknown>> }> = [];
  const env = {
    AI: {
      run: async (model: string, input: Record<string, unknown>) => {
        seen.push({ model, messages: input.messages as Array<Record<string, unknown>> });
        return { response: '{"reply":"Red sneaker spotted"}' };
      },
    },
  } as unknown as Env;

  const provider = new WorkersAIVisionProvider(env);
  const res = await provider.generateMultimodal(
    makeInput({
      systemInstruction: 'You are the visual matcher.',
      prompt: 'what is this?',
      imageBase64: 'aGVsbG8=',
      imageMimeType: 'image/png',
    })
  );
  assert.equal(res.text, '{"reply":"Red sneaker spotted"}');
  const firstCall = seen[0];
  assert.ok(firstCall, 'expected one vision binding call');
  assert.match(firstCall.model, /llama-3\.2-11b-vision/);
  const last = firstCall.messages[firstCall.messages.length - 1];
  assert.ok(last, 'expected a final user message');
  const content = last.content as Array<Record<string, unknown>>;
  const textPart = content[0] as { type: string; text: string } | undefined;
  const imgPart = content[1] as { type: string; image_url: { url: string } } | undefined;
  assert.ok(textPart && imgPart, 'expected text + image parts');
  assert.equal(textPart.type, 'text');
  assert.ok(textPart.text.includes('visual matcher'));
  assert.equal(imgPart.type, 'image_url');
  assert.ok(imgPart.image_url.url.startsWith('data:image/png;base64,'));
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
