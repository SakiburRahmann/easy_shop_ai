import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSafeProductSlug,
  normalizeAiDiscountInput,
  parseStructuredAiJson,
} from './ai-route-helpers.js';

test('parseStructuredAiJson handles plain, fenced, and prose-wrapped JSON objects', () => {
  assert.deepEqual(parseStructuredAiJson('{"reply":"hi","escalated":false}'), {
    reply: 'hi',
    escalated: false,
  });

  assert.deepEqual(parseStructuredAiJson('```json\n{"reply":"ok"}\n```'), {
    reply: 'ok',
  });

  assert.deepEqual(parseStructuredAiJson('Here is the result: {"reply":"done"} thanks!'), {
    reply: 'done',
  });

  assert.equal(parseStructuredAiJson('[1, 2, 3]'), null);
  assert.equal(parseStructuredAiJson('not json at all'), null);
  assert.equal(parseStructuredAiJson(''), null);
});

test('buildSafeProductSlug falls back safely for non-ASCII or punctuation titles', () => {
  assert.equal(buildSafeProductSlug('Ceramic Matcha Bowl!', '4321'), 'ceramic-matcha-bowl-4321');
  assert.equal(buildSafeProductSlug('!!!', '9999'), 'item-9999');
  assert.equal(buildSafeProductSlug('日本語商品', 'ab12'), 'item-ab12');
});

test('normalizeAiDiscountInput clamps percentage bounds and sanitizes code', () => {
  assert.deepEqual(
    normalizeAiDiscountInput({
      code: 'summer 25!',
      type: 'percentage',
      value: 150,
      minOrderCents: -50,
    }),
    {
      code: 'SUMMER25',
      description: 'Created by Seller AI',
      type: 'percentage',
      value: 100,
      minOrderCents: 0,
    }
  );

  assert.deepEqual(
    normalizeAiDiscountInput({
      code: 'save500',
      type: 'fixed',
      value: 500,
      minOrderCents: 2500,
      description: '$5 off orders over $25',
    }),
    {
      code: 'SAVE500',
      description: '$5 off orders over $25',
      type: 'fixed',
      value: 500,
      minOrderCents: 2500,
    }
  );

  assert.equal(normalizeAiDiscountInput({ code: 'X', value: 10 }), null);
});
