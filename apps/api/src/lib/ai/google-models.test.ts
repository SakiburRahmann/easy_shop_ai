import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GOOGLE_AI_MODEL_FALLBACK_CHAIN,
  GOOGLE_AI_PRIMARY_MODEL,
  GoogleModelCooldownTracker,
  buildGoogleGeneratePayload,
  buildGoogleModelChain,
  classifyGoogleApiError,
  cooldownMsForGoogleError,
  exampleFromSchema,
  schemaShapeInstruction,
  supportsNativeSystemAndSchema,
} from './google-models.js';

test('buildGoogleModelChain preserves owner-mandated order starting with gemini-3.5-flash-lite', () => {
  const chain = buildGoogleModelChain();
  assert.equal(chain[0], 'gemini-3.5-flash-lite');
  assert.equal(chain[1], 'gemma-4-31b-it');
  assert.equal(chain[2], 'gemma-4-26b-a4b-it');
  assert.equal(chain[3], 'gemini-3.1-flash-lite');
  // Tail audit 2026-12-09: only verified-live free chat models remain, latest -> oldest.
  // 'gemini-3-flash' (wrong ID, real: gemini-3-flash-preview), deprecated gemini-2.5-*,
  // unhosted gemma-3-12b/4b and shut-down gemini-2.0-* must never re-enter the chain.
  assert.equal(chain[4], 'gemini-3-flash-preview');
  assert.equal(chain[5], 'gemma-3-27b-it');
  assert.equal(chain.length, 6);
  for (const dead of ['gemini-3-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemma-3-12b-it', 'gemma-3-4b-it', 'gemini-2.0-flash', 'gemini-2.0-flash-lite']) {
    assert.ok(!chain.includes(dead), `dead model ${dead} must not be in the chain`);
  }
  assert.deepEqual(chain, [...GOOGLE_AI_MODEL_FALLBACK_CHAIN]);
});

test('buildGoogleModelChain respects configured override and deduplicates entries', () => {
  const chain = buildGoogleModelChain('gemma-4-31b-it');
  assert.equal(chain[0], 'gemma-4-31b-it');
  assert.equal(chain.filter((m) => m === 'gemma-4-31b-it').length, 1);
  assert.ok(chain.includes(GOOGLE_AI_PRIMARY_MODEL));

  const custom = buildGoogleModelChain('gemini-3.5-flash-lite', 'gemma-4-31b-it, gemini-3.5-flash-lite, gemma-4-26b-a4b-it');
  assert.deepEqual(custom, ['gemini-3.5-flash-lite', 'gemma-4-31b-it', 'gemma-4-26b-a4b-it']);
});

test('classifyGoogleApiError distinguishes global blocks from per-model quota limits', () => {
  assert.equal(classifyGoogleApiError(new Error('400 FAILED_PRECONDITION: User location is not supported')), 'global_unavailable');
  assert.equal(classifyGoogleApiError(new Error('API_KEY_INVALID')), 'global_unavailable');
  assert.equal(classifyGoogleApiError(new Error('429 RESOURCE_EXHAUSTED: Quota exceeded for day')), 'rate_limited');
  assert.equal(classifyGoogleApiError(new Error('404 NOT_FOUND: models/gemini-3-flash is not found')), 'model_unavailable');
  assert.equal(classifyGoogleApiError(new Error('400 INVALID_ARGUMENT: Developer instruction is not enabled')), 'unsupported_feature');
  assert.equal(classifyGoogleApiError(new Error('503 UNAVAILABLE: model overloaded')), 'transient');
  assert.equal(classifyGoogleApiError(new Error('Unexpected parse bug')), 'fatal');

  assert.ok(cooldownMsForGoogleError('rate_limited') > 0);
  assert.ok(cooldownMsForGoogleError('model_unavailable') >= cooldownMsForGoogleError('rate_limited'));
  assert.equal(cooldownMsForGoogleError('global_unavailable'), 0);
});

test('GoogleModelCooldownTracker skips cooling-down models and resets after expiry', () => {
  const tracker = new GoogleModelCooldownTracker();
  const chain = ['gemini-3.5-flash-lite', 'gemma-4-31b-it', 'gemma-4-26b-a4b-it'];

  assert.deepEqual(tracker.pickCandidates(chain, 1000), chain);

  tracker.markFailed('gemini-3.5-flash-lite', 60_000, 1000);
  assert.deepEqual(tracker.pickCandidates(chain, 2000), ['gemma-4-31b-it', 'gemma-4-26b-a4b-it']);

  // After expiry, primary model becomes eligible again.
  assert.deepEqual(tracker.pickCandidates(chain, 62_000), chain);

  // When all models are cooling down, returns earliest-expiring candidates to probe recovery.
  tracker.markFailed('gemini-3.5-flash-lite', 10_000, 100_000);
  tracker.markFailed('gemma-4-31b-it', 30_000, 100_000);
  tracker.markFailed('gemma-4-26b-a4b-it', 20_000, 100_000);
  assert.deepEqual(tracker.pickCandidates(chain, 101_000), ['gemini-3.5-flash-lite', 'gemma-4-26b-a4b-it']);
});

test('buildGoogleGeneratePayload uses native config for Gemini/Gemma-4 and inline fallback for Gemma-3', () => {
  assert.equal(supportsNativeSystemAndSchema('gemini-3.5-flash-lite'), true);
  assert.equal(supportsNativeSystemAndSchema('gemma-4-31b-it'), true);
  assert.equal(supportsNativeSystemAndSchema('gemma-3-27b-it'), false);

  const schema = { type: 'OBJECT', properties: { reply: { type: 'STRING' } } } as never;

  const nativePayload = buildGoogleGeneratePayload('gemma-4-31b-it', {
    systemInstruction: 'Be helpful',
    prompt: 'hello',
    responseSchema: schema,
  });
  assert.equal(nativePayload.usedInlineSystem, false);
  assert.equal(nativePayload.config.systemInstruction, 'Be helpful');
  assert.equal(nativePayload.config.responseMimeType, 'application/json');

  const gemma3Payload = buildGoogleGeneratePayload('gemma-3-27b-it', {
    systemInstruction: 'Be helpful',
    prompt: 'hello',
    responseSchema: schema,
  });
  assert.equal(gemma3Payload.usedInlineSystem, true);
  assert.deepEqual(gemma3Payload.config, {});
  const textPart = gemma3Payload.contents[0]?.parts[0]?.text ?? '';
  assert.match(textPart, /Be helpful/);
  assert.match(textPart, /hello/);
  // 2026-12-10 schema-echo RCA: compat mode now pastes the ANSWER shape, not the schema template
  assert.match(textPart, /EXACTLY these top-level keys/);
  assert.match(textPart, /"reply":"<text>"/);
  assert.doesNotMatch(textPart, /"type":"OBJECT"/);
});

test('schemaShapeInstruction shows the ANSWER shape, never the raw schema template', () => {
  const schema = {
    type: 'OBJECT',
    properties: {
      reply: { type: 'STRING' },
      escalated: { type: 'BOOLEAN' },
      citedProductIds: { type: 'ARRAY', items: { type: 'STRING' } },
    },
    required: ['reply', 'escalated'],
  } as const;
  const note = schemaShapeInstruction(schema);
  // Example object derived from the schema — the keys the model must emit
  assert.ok(note.includes('"reply":"<text>"'), 'string props become <text> placeholders');
  assert.ok(note.includes('"escalated":false'), 'boolean props become false');
  assert.ok(note.includes('"citedProductIds":["<text>"]'), 'array props become a one-item example');
  // The template-bait keys that trigger schema-echo completions must NOT appear
  assert.ok(!note.includes('"type":"OBJECT"'), 'raw schema JSON must not be pasted');
  assert.ok(!note.includes('"required"'), 'raw schema JSON must not be pasted');
  // Non-object schema falls back to the generic strict-JSON instruction
  assert.ok(schemaShapeInstruction(undefined).includes('single valid JSON object'));
});

test('exampleFromSchema walks nested objects and scalars', () => {
  assert.deepEqual(exampleFromSchema({ type: 'OBJECT', properties: { a: { type: 'STRING' }, b: { type: 'NUMBER' }, c: { type: 'INTEGER' } } }), {
    a: '<text>',
    b: 0,
    c: 0,
  });
  assert.deepEqual(exampleFromSchema({ type: 'ARRAY', items: { type: 'BOOLEAN' } }), [false]);
  assert.deepEqual(exampleFromSchema('not-a-schema'), {});
});
