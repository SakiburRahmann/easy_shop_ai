import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSafeProductSlug,
  normalizeAiDiscountInput,
  normalizeAiQuotes,
  parseAiAstOps,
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

test('parseStructuredAiJson recovers single-quoted pseudo-JSON from small models', () => {
  // Live-verified Llama 3.3 output shape (Workers AI, 2026-12-06).
  assert.deepEqual(
    parseStructuredAiJson(
      "{'reply': 'Here are some gift ideas for a friend who loves cooking', 'searchQuery': 'cooking gift'}"
    ),
    { reply: 'Here are some gift ideas for a friend who loves cooking', searchQuery: 'cooking gift' }
  );

  assert.deepEqual(
    parseStructuredAiJson("Sure! ```json\n{'reply': 'ok', 'escalated': false}\n```"),
    { reply: 'ok', escalated: false }
  );

  // Raw newlines inside single-quoted strings must survive as escaped \n.
  assert.deepEqual(parseStructuredAiJson("{'reply': 'line one\nline two'}"), { reply: 'line one\nline two' });
});

test('normalizeAiQuotes stays balanced or gives up cleanly', () => {
  assert.equal(normalizeAiQuotes("{'a': 'b'}"), '{"a": "b"}');
  // Already-strict JSON passes through untouched.
  assert.equal(normalizeAiQuotes('{"a": "b"}'), '{"a": "b"}');
  // Unbalanced input returns null instead of corrupting the payload.
  assert.equal(normalizeAiQuotes("{'a': 'b"), null);
  // Apostrophes inside double-quoted spans are left alone.
  assert.equal(normalizeAiQuotes(`{"reply": "the seller's shop"}`), `{"reply": "the seller's shop"}`);
});


test('parseAiAstOps handles arrays, JSON strings, fenced blocks, and single-quoted Llama output', () => {
  assert.deepEqual(
    parseAiAstOps([{ op: 'update_theme', patch: { animationPreset: 'bold' } }]),
    [{ op: 'update_theme', patch: { animationPreset: 'bold' } }]
  );
  assert.deepEqual(
    parseAiAstOps("[{'op':'update_theme','patch':{'palette':{'primary':'#111111'}}}]"),
    [{ op: 'update_theme', patch: { palette: { primary: '#111111' } } }]
  );
  assert.deepEqual(
    parseAiAstOps('```json\n[{"op":"remove_section","pageSlug":"home","sectionId":"sec-1"}]\n```'),
    [{ op: 'remove_section', pageSlug: 'home', sectionId: 'sec-1' }]
  );
  assert.deepEqual(parseAiAstOps([{ notAnOp: true }]), []);
  assert.deepEqual(parseAiAstOps('invalid json'), []);
  assert.deepEqual(parseAiAstOps(null), []);
});
